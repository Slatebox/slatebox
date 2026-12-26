// The files a browser needs to cut out a photo: each one's size, SHA-256, where it came from and its license. They are
// not in git (about 150 MB): node scripts/cutout-files.mjs <folder> fetches and checks them, and the server serves them
// from there (server/cutout/files.mjs). The browser checks each one again before it uses it. Data only: no imports.
//
// gpu: a device whose browser has WebGPU with half precision; cpu: every other one, in WebAssembly.
// The two model files are written by scripts/cutout-model/export.py from the source named beside them.
const ONNX = { from: 'npm onnxruntime-web 1.31.1', license: 'MIT (c) Microsoft Corporation' }
const MODEL = { from: 'huggingface.co/ZhengPeng7/BiRefNet_lite at 2ae66b9b0d60c56f52edeb37328a1fa5e425bfcc, written for the browser by scripts/cutout-model/export.py', license: 'MIT (c) 2024 ZhengPeng' }

export const CUTOUT_FILES = Object.freeze({
  version: 1,
  sets: {
    gpu: { size: 1024, model: 'gpu-1024.bin', wasm: 'ort-wasm-simd-threaded.asyncify.wasm', runtime: 'ort.webgpu.min.mjs', glue: 'ort-wasm-simd-threaded.asyncify.mjs' },
    cpu: { size: 512, model: 'cpu-512.bin', wasm: 'ort-wasm-simd-threaded.wasm', runtime: 'ort.wasm.min.mjs', glue: 'ort-wasm-simd-threaded.mjs' },
  },
  files: [
    { name: 'gpu-1024.bin', bytes: 56271152, sha256: '41554a6cc1274b7f8f79b3e68ae918ba73de259f94326d487b7573e565fa997c', ...MODEL },
    { name: 'cpu-512.bin', bytes: 51376020, sha256: 'aa4e2cc4613a24bb8dc0d924641cf90fcc4d95ab750eaf27b3b8e101fe8270dc', ...MODEL },
    { name: 'ort.webgpu.min.mjs', bytes: 70742, sha256: '329cd956772397a1aedd668e911195d39afefb182f6fc14aafa4f08ac8d8f379', ...ONNX },
    { name: 'ort-wasm-simd-threaded.asyncify.mjs', bytes: 53457, sha256: '59cf781530e1a16df2a291d78798e3ec1152467edaec402d6f9599d85047c302', ...ONNX },
    { name: 'ort-wasm-simd-threaded.asyncify.wasm', bytes: 28747738, sha256: 'ca319e9539cd0f1e291cf56074760121eaf39650f5dbf84b6e52c07f4b2944ec', ...ONNX },
    { name: 'ort.wasm.min.mjs', bytes: 53725, sha256: 'c21d9c326d453a4a61398270c804d5979e118540597cb0c07f7b3d64e6098234', ...ONNX },
    { name: 'ort-wasm-simd-threaded.mjs', bytes: 24738, sha256: '30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3', ...ONNX },
    { name: 'ort-wasm-simd-threaded.wasm', bytes: 14848852, sha256: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d', ...ONNX },
  ],
})

/** Where scripts/cutout-files.mjs gets the runtime's files: one package, checked whole, only the six files above taken. */
export const CUTOUT_PACKAGE = Object.freeze({
  url: 'https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.31.1.tgz',
  sha512: '5GeH+bWQ+HxM10z7erGlsWqryrwMbSvm/1tkIsKTT48g0fI19VXVVC435t4t7VsPdSQeS7NmuZPXrQ73k82URw==',
})
/** The licenses kept beside the files, as they came. */
export const CUTOUT_NOTICES = Object.freeze([
  { name: 'onnxruntime.LICENSE.txt', url: 'https://raw.githubusercontent.com/microsoft/onnxruntime/v1.31.1/LICENSE', sha256: '2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c' },
  { name: 'onnxruntime.ThirdPartyNotices.txt', url: 'https://raw.githubusercontent.com/microsoft/onnxruntime/v1.31.1/ThirdPartyNotices.txt', sha256: '143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3' },
  { name: 'birefnet.LICENSE.txt', url: 'https://raw.githubusercontent.com/ZhengPeng7/BiRefNet/2713d1293ce8a923d5878f1f30177b78770bf24c/LICENSE', sha256: '92a7089e0915fc32bc40067560b398f1e6a7a5958abd7d04eda393629a5acefb' },
])
