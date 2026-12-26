# Makes the cut-out model files the browser loads (web/app/public/cutout/) from BiRefNet lite's own weights.
#
#   uv run --python 3.12 --with-requirements scripts/cutout-model/requirements.txt python scripts/cutout-model/export.py <out folder> [photo.jpg ...]
#
# Why not a ready-made ONNX file: the published one asks a graphics card for more buffers in one step than WebGPU
# allows, and needs over 4 GB without one, more than a WebAssembly program may have. Both come from how its deformable
# convolutions were written out. Here they are written for each place they run:
#   gpu-1024   WebGPU: samples in groups of eight (Gather) and a 1 x 1 convolution, half precision, a 1024 x 1024 view
#   cpu-512    WebAssembly: the ONNX DeformConv operator, full precision, a 512 x 512 view
# The weights are the published ones, unchanged but for rounding: each large tensor is kept as 8 bits a number with one
# scale for each output, which makes the download half the size. pack() writes that file; public/cutout/pack.mjs reads it.
#
# Source, checksums and licenses: web/app/imports/api/common/design/cutout-files.mjs. The model and its code are MIT (c) 2024 ZhengPeng.
import hashlib, json, os, re, struct, sys, urllib.request

import numpy as np
import onnx
import onnxsim
import torch
import torch.nn.functional as F
from onnx import numpy_helper

REPO = 'https://huggingface.co/ZhengPeng7/BiRefNet_lite/resolve/2ae66b9b0d60c56f52edeb37328a1fa5e425bfcc/'
SOURCE = {
    'model.safetensors': '4417d89795250e698c3cb0ae8df15743810065f646f48a694fdfa7ca052d0815',
    'birefnet.py': None, 'BiRefNet_config.py': None, 'config.json': None,
}
GROUP = 8
MIN_Q8 = 4096  # smaller tensors stay as they are


def fetch(folder):
    os.makedirs(folder, exist_ok=True)
    for name, want in SOURCE.items():
        path = os.path.join(folder, name)
        if not os.path.exists(path):
            urllib.request.urlretrieve(REPO + name, path)
        got = hashlib.sha256(open(path, 'rb').read()).hexdigest()
        if want and got != want:
            raise SystemExit(f'{name}: checksum {got}, expected {want}')


class DeformConv(torch.autograd.Function):
    """torchvision's deform_conv2d, written as the ONNX operator of the same meaning."""

    @staticmethod
    def forward(ctx, x, w, offset, mask, pad, shape):
        from torchvision.ops import deform_conv2d
        return deform_conv2d(x, offset, w, None, padding=pad, mask=mask)

    @staticmethod
    def symbolic(g, x, w, offset, mask, pad, shape):
        zeros = g.op('Constant', value_t=torch.zeros(256, dtype=torch.float32))
        return g.op('DeformConv', x, w, offset, zeros, mask, pads_i=[pad] * 4, strides_i=[1, 1], dilations_i=[1, 1], group_i=1, offset_group_i=1).setType(x.type().with_sizes(shape))


def grouped(x, w, offset, mask, pad):
    """The same sum from steps a graphics card has in ONNX Runtime Web (it has neither DeformConv nor GridSample): for each
    kernel place, the map read where the offsets say, from its four nearest numbers, then a 1 x 1 convolution."""
    out_c, in_c, kh, kw = (int(v) for v in w.shape)
    c, h, width = (int(v) for v in x.shape[1:])
    k = kh * kw
    ys = (torch.arange(h) - pad).view(1, h, 1).float()
    xs = (torch.arange(width) - pad).view(1, 1, width).float()
    ky = torch.arange(kh).repeat_interleave(kw).view(k, 1, 1).float()
    kx = torch.arange(kw).repeat(kh).view(k, 1, 1).float()
    # (places in full precision: half cannot name every place of a map)
    off = offset.float().view(k, 2, h, width)
    # A rim of zeros, so a place outside the map reads zero.
    flat_x = F.pad(x, (1, 1, 1, 1)).reshape(1, c, (h + 2) * (width + 2))
    flat = w.reshape(out_c, in_c, k)
    total = None
    for a in range(0, k, GROUP):
        n = min(GROUP, k - a)
        py = off[a:a + n, 0] + ys + ky[a:a + n] + 1.0
        px = off[a:a + n, 1] + xs + kx[a:a + n] + 1.0
        y0, x0 = torch.floor(py), torch.floor(px)
        fy, fx = (py - y0).to(x.dtype), (px - x0).to(x.dtype)
        got = None
        for dy, wy in ((0.0, 1 - fy), (1.0, fy)):
            for dx, wx in ((0.0, 1 - fx), (1.0, fx)):
                at = torch.clamp(y0 + dy, 0, h + 1) * (width + 2) + torch.clamp(x0 + dx, 0, width + 1)
                part = Take.apply(flat_x, at.reshape(-1).to(torch.int32), [1, c, n * h * width]).view(1, c, n, h * width) * (wy * wx).view(1, 1, n, h * width)
                got = part if got is None else got + part
        s = got * mask[:, a:a + n].reshape(1, 1, n, h * width)
        part = F.conv2d(s.view(1, c * n, h, width), flat[:, :, a:a + n].reshape(out_c, c * n, 1, 1))
        total = part if total is None else total + part
    return total


class Take(torch.autograd.Function):
    """Numbers of a flat map by place, with 32-bit places: a graphics card has no 64-bit ones."""

    @staticmethod
    def forward(ctx, x, at, shape):
        return x.index_select(2, at)

    @staticmethod
    def symbolic(g, x, at, shape):
        return g.op('Gather', x, at, axis_i=2).setType(x.type().with_sizes(shape))


class Mean(torch.nn.Module):
    """The average of a map in two steps: one step adds up to 65,536 numbers, more than half precision can hold."""

    def forward(self, x):
        return F.avg_pool2d(x, 16).mean((2, 3), keepdim=True)


def load(src, kind):
    sys.path.insert(0, os.path.dirname(src))
    package = os.path.basename(src)
    open(os.path.join(src, '__init__.py'), 'a').close()
    module = __import__(f'{package}.birefnet', fromlist=['x'])
    config = __import__(f'{package}.BiRefNet_config', fromlist=['x'])
    model = module.BiRefNet(bb_pretrained=False, config=config.BiRefNetConfig(bb_pretrained=False))
    from safetensors.torch import load_file
    # (the file's own names for a compiled module)
    state = {re.sub(r'^(module\.|_orig_mod\.)+', '', name): t.float() for name, t in load_file(os.path.join(src, 'model.safetensors')).items()}
    missing, extra = model.load_state_dict(state, strict=False)
    # (counters used only while training)
    extra = [name for name in extra if not name.endswith('num_batches_tracked')]
    if missing or extra:
        raise SystemExit(f'weights do not fit: {len(missing)} missing {missing[:4]}, {len(extra)} extra {extra[:4]}')
    model.eval()
    if kind:
        for part in model.modules():
            if type(part).__name__ == 'DeformableConv2d':
                part.forward = deform_forward(part, kind)
            if type(part).__name__ == 'ASPPDeformable':
                part.global_avg_pool[0] = Mean()
    return model


def deform_forward(part, kind):
    def forward(x):
        offset = part.offset_conv(x)
        mask = 2.0 * torch.sigmoid(part.modulator_conv(x))
        w = part.regular_conv.weight
        if kind == 'gpu':
            return grouped(x, w, offset, mask, part.padding)
        return DeformConv.apply(x, w, offset, mask, part.padding, [1, int(w.shape[0]), int(x.shape[2]), int(x.shape[3])])
    return forward


class Alpha(torch.nn.Module):
    """How much of each pixel to keep, 0 to 1."""

    def __init__(self, model, half):
        super().__init__()
        self.model, self.half = model, half

    def forward(self, photo):
        out = self.model(photo.half() if self.half else photo)[-1]
        return torch.sigmoid(out.float())


def export(model, kind, size, path):
    half = kind == 'gpu'
    # Built from the same model for both: only the way the sum is written differs.
    wrapped = Alpha(model.half() if half else model.float(), half)
    x = torch.rand(1, 3, size, size)
    with torch.no_grad():
        torch.onnx.export(wrapped, (x,), path, input_names=['photo'], output_names=['alpha'], opset_version=20, dynamo=False, do_constant_folding=True)
    simple, ok = onnxsim.simplify(onnx.load(path))
    if not ok:
        raise SystemExit('the simplified graph does not answer the same')
    onnx.save(simple, path)
    return simple


def slices(array, axis):
    return array.reshape(array.shape[0], -1) if axis == 0 else np.moveaxis(array, -1, 0).reshape(array.shape[-1], -1)


def pack(graph, dtype, path):
    """One file: the graph, then every large number table, most as 8 bits with a scale for each output."""
    used = {name: node for node in graph.graph.node for name in node.input}
    rows, blobs, at, offset = [], [], 0, 0
    keep = []
    width = {'f16': 2, 'f32': 4}[dtype]
    kind = {'f16': np.float16, 'f32': np.float32}[dtype]
    for t in graph.graph.initializer:
        a = numpy_helper.to_array(t)
        if a.dtype != kind or a.size < 256:
            keep.append(t)
            continue
        flat = a.astype(np.float32)
        node = used.get(t.name)
        if a.size >= MIN_Q8 and a.ndim >= 2 and node is not None and node.op_type in ('Conv', 'MatMul', 'Gemm', 'DeformConv'):
            axis = -1 if node.op_type in ('MatMul', 'Gemm') else 0
            s = slices(flat, axis)
            scale = np.maximum(np.abs(s).max(1), 1e-12) / 127
            shape = (-1,) + (1,) * (a.ndim - 1) if axis == 0 else (1,) * (a.ndim - 1) + (-1,)
            q = np.clip(np.round(flat / scale.reshape(shape)), -127, 127).astype(np.int8)
            body = scale.astype('<f4').tobytes() + q.tobytes()
            row = {'q': int(scale.size), 'last': axis == -1}
        else:
            body = a.astype(kind).tobytes()
            row = {'q': 0}
        body += b'\0' * (-len(body) % 4)
        size = a.size * width
        rows.append({'n': int(a.size), 'to': offset, 'at': at, **row})
        blobs.append(body)
        at += len(body)
        ref = keep_external(t, a, offset, size)
        keep.append(ref)
        offset += size + (-size % 64)
    del graph.graph.initializer[:]
    graph.graph.initializer.extend(keep)
    body = graph.SerializeToString()
    head = json.dumps({'v': 1, 'type': dtype, 'graph': len(body), 'bytes': offset, 'tables': rows}, separators=(',', ':')).encode()
    head += b' ' * (-(8 + len(head)) % 4)
    body_pad = body + b'\0' * (-len(body) % 4)
    with open(path, 'wb') as f:
        f.write(b'SBCO' + struct.pack('<I', len(head)) + head + body_pad)
        for b in blobs:
            f.write(b)
    return {'bytes': os.path.getsize(path), 'sha256': hashlib.sha256(open(path, 'rb').read()).hexdigest(), 'graph': len(body), 'expanded': offset, 'tables': len(rows)}


def keep_external(t, a, offset, size):
    ref = onnx.TensorProto()
    ref.name, ref.data_type = t.name, t.data_type
    ref.dims.extend(a.shape)
    ref.data_location = onnx.TensorProto.EXTERNAL
    for key, value in (('location', 'weights'), ('offset', str(offset)), ('length', str(size))):
        e = ref.external_data.add()
        e.key, e.value = key, value
    return ref


def photo_input(path, size):
    from PIL import Image
    im = Image.open(path).convert('RGB').resize((size, size), Image.BILINEAR)
    x = np.asarray(im, np.float32) / 255
    x = (x - np.array([0.485, 0.456, 0.406], np.float32)) / np.array([0.229, 0.224, 0.225], np.float32)
    return torch.from_numpy(x.transpose(2, 0, 1)[None].copy())


def main():
    out, photos = sys.argv[1], sys.argv[2:]
    src = os.path.join(out, 'birefnet_lite')
    fetch(src)
    done = {}
    for name, kind, size in (('gpu-1024', 'gpu', 1024), ('cpu-512', 'cpu', 512)):
        path = os.path.join(out, name + '.onnx')
        own = load(src, None)
        model = load(src, kind)
        with torch.no_grad():
            for p in photos[:3]:
                x = photo_input(p, size)
                a, b = torch.sigmoid(own(x)[-1]), Alpha(model, False)(x)
                print(name, os.path.basename(p), 'as published against as written here: mean difference', float((a - b).abs().mean()), 'most', float((a - b).abs().max()), flush=True)
        graph = export(model, kind, size, path)
        done[name] = pack(graph, 'f16' if kind == 'gpu' else 'f32', os.path.join(out, name + '.bin'))
        print(name, len(graph.graph.node), 'steps', done[name], flush=True)
    json.dump(done, open(os.path.join(out, 'packed.json'), 'w'), indent=2)


if __name__ == '__main__':
    main()
