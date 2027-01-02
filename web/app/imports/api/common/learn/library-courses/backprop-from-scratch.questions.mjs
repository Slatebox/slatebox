// The second and third questions of Backprop from scratch's badge checks (other-questions.mjs has the rules).
import { ROOT, flow, match, number, order, pick, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-derivatives': [
    [
      pick('y = a * b with a = 4 and b = 5. After y.backward(), what is a.grad?', ['4', '20', '*5', '1'], 'For a product, a\'s gradient is the other input\'s value (b = 5) times the output\'s gradient (1).'),
      pick('y = a * b with a = -1 and b = 7. After y.backward(), what is b.grad?', ['7', '*-1', '-7', '1'], 'For a product, b\'s gradient is the other input\'s value (a = -1) times the output\'s gradient (1).'),
    ],
    [
      number('a = Value(2.0), y = a**3, then y.backward(). What is a.grad?', 12, 'The power rule: 3 times 2 to the power 2 is 12, times the output\'s gradient of 1.', { derive: true, range: [0, 20] }),
      number('a = Value(5.0), y = a**2, then y.backward(). What is a.grad?', 10, 'The power rule: 2 times 5 to the power 1 is 10, times the output\'s gradient of 1.', { derive: true, range: [0, 20] }),
    ],
    [
      number('Same y = a * b with a = 4 and b = 5. What is b.grad?', 4, 'The product rule the other way: b\'s gradient is a\'s value (4) times the output\'s gradient (1).', { derive: true, range: [-10, 10] }),
      number('Same y = a * b with a = -1 and b = 7. What is a.grad?', 7, 'The product rule the other way: a\'s gradient is b\'s value (7) times the output\'s gradient (1).', { derive: true, range: [-10, 10] }),
    ],
  ],
  'check-value-graph': [
    [
      pick('What does a Value\'s _op hold?', ['The next operation in line', 'Its gradient', 'A copy of its inputs', '*The operation that produced it'], 'A Value remembers the operation that made it, in _op, and the Values it was made from, in _prev.'),
      pick('You want to walk back from a result to the Values it came from. Which field do you follow?', ['*_prev', 'grad', '_op', 'data'], '_prev holds the Values a result was made from, so following it leads back through the graph.'),
    ],
    [
      tree('What does the graph of y = (p + q) * r + s look like: which operation uses g = p + q, and which operation does each input feed?', 'y = h + s', [
        [ROOT, ['s', 'bp-f6']],
        ['h = g * r', ['r', 'bp-f5']],
        ['h = g * r > *g = p + q', ['p', 'bp-f6'], ['q', 'bp-f6']],
      ], 'Each Value keeps the Values it was made from: y from h and s, h from g and r, g from p and q.'),
      tree('What does the graph of L = (a + b + c) * d look like: which operation uses t = a + b, and which operation does each input feed?', 'L = u * d', [
        [ROOT, ['d', 'bp-f5']],
        ['u = t + c', ['c', 'bp-f6']],
        ['u = t + c > *t = a + b', ['a', 'bp-f6'], ['b', 'bp-f6']],
      ], 'Each Value keeps the Values it was made from: L from u and d, u from t and c, t from a and b.'),
    ],
    [
      number('d = a + b, then e = d + c. How many Values are in the whole graph of e, with e itself?', 5, 'The three inputs a, b and c, the sum d and the result e: 5 Values.', { derive: true, range: [0, 10] }),
      number('s = a + b + c + d adds two Values at a time. How many new Values does that make, with s itself?', 3, 'Four Values need three additions, and every addition makes one new Value.', { derive: true, range: [0, 10] }),
    ],
  ],
  'check-backprop-by-hand': [
    [
      match('Which operation follows each rule on the way back?', ['A power', 'A sum', 'A product'], [
        ['Every input gets the output\'s gradient as it is', 'A sum', 'bp-f9'], ['Each gradient is scaled by the other input', 'A product', 'bp-f10'], ['The gradient is scaled by n * x**(n - 1)', 'A power', 'bp-f3'],
      ], 'A sum passes the gradient on, a product scales it by the other input\'s value, and a power uses the power rule.'),
      match('out.grad is the output\'s gradient. What does the input a get from each operation?', ['b * out.grad', 'n * a**(n - 1) * out.grad', 'out.grad'], [
        ['out = a + b', 'out.grad', 'bp-f9'], ['out = a * b', 'b * out.grad', 'bp-f10'], ['out = a**n', 'n * a**(n - 1) * out.grad', 'bp-f3'],
      ], 'Every rule multiplies the output\'s gradient by its own local derivative: 1 for a sum, b for a product, n * a**(n - 1) for a power.'),
    ],
    [
      number('a = 3, b = 2, c = 1, f = 4, and L = (a * b + c) * f. After L.backward(), what is a.grad?', 8, 'The sum gets f = 4 and passes it on to a * b. Then a gets b times that: 2 * 4 = 8.', { derive: true }),
      number('a = 4, b = -2, c = 5, f = 3, and L = (a * b + c) * f. After L.backward(), what is a.grad?', -6, 'The sum gets f = 3 and passes it on to a * b. Then a gets b times that: -2 * 3 = -6.', { derive: true }),
    ],
    [
      number('Same expression, with a = 3, b = 2, c = 1 and f = 4: what is c.grad?', 4, 'The sum a * b + c has the gradient f = 4, and a sum passes its gradient on unchanged.', { derive: true }),
      number('Same expression, with a = 4, b = -2, c = 5 and f = 3: what is c.grad?', 3, 'The sum a * b + c has the gradient f = 3, and a sum passes its gradient on unchanged.', { derive: true }),
    ],
  ],
  'check-backward-automatic': [
    [
      order('Someone calls backward() on a result. In which order do these lines run?', ['build_topo(self)', 'self.grad = 1', 'for v in reversed(topo): v._backward()'], 'First the topological order, then the output\'s gradient of 1, then every _backward in reverse order.'),
      order('What happens to the graph while backward() runs, in order?', ['Its nodes are put into a topological order', 'The gradient of the result becomes 1', 'The gradients of the inputs are filled in'], 'The order comes first, then the 1 at the output, and from there the gradients flow back to the inputs.'),
    ],
    [
      number('b = a + a + a, then b.backward(). What is a.grad?', 3, 'a is used three times, each use adds 1, and += collects them: 3.', { derive: true, range: [0, 10] }),
      number('a = 4 and b = a * a, then b.backward(). What is a.grad?', 8, 'a is both inputs of the product. Each use adds the other input\'s value, 4, so += collects 4 + 4 = 8.', { derive: true, range: [0, 20], tolerance: { kind: 'abs', full: 0, half: 1 } }),
    ],
    [
      says(false, 'backward() needs you to work out the output\'s own gradient by hand first.', 'backward() sets the output\'s own gradient to 1 by itself.'),
      says(true, 'Before any node passes a gradient back, the gradient of the output is already 1.', 'backward() sets it to 1 and only then calls each _backward.'),
    ],
  ],
  'check-pytorch': [
    [
      pick('What happens to a neuron in micrograd\'s graph?', ['It stays one large step', '*It is chopped into single adds and multiplies', 'It is handed to PyTorch', 'It is left out'], 'The graph only operates over scalar values, so each neuron becomes many small operations.'),
      pick('What is the big difference between micrograd and PyTorch?', ['Only PyTorch uses the chain rule', 'micrograd has no gradients', '*PyTorch works on whole tensors at once', 'PyTorch can only add'], 'micrograd works on one number at a time and PyTorch on whole tensors. The chain rule underneath is the same.'),
    ],
    [
      number('About how many lines long is the neural network library on top of micrograd\'s engine?', 50, 'About 50 lines, next to about 100 for the engine.', { tolerance: { kind: 'ratio', full: 0.4, half: 1.5 } }),
      number('Take micrograd\'s engine and its neural network library together. About how many lines is that?', 150, 'About 100 lines for the engine and about 50 for the library make about 150.', { derive: true, tolerance: { kind: 'ratio', full: 0.4, half: 1.5 } }),
    ],
    [
      pick('Someone who knows PyTorch opens micrograd\'s neural network library. What will they notice?', ['It has no layers', 'It only works on images', 'It has to be used from a browser', '*It is used in much the same way'], 'The library has a PyTorch-like API.'),
      pick('Whose API does micrograd\'s neural network library look like?', ['A database\'s', '*PyTorch\'s', 'A spreadsheet\'s', 'A web browser\'s'], 'Its API is PyTorch-like.'),
    ],
  ],
  'check-neural-net': [
    [
      pick('In MLP(2, [8, 8, 1]), which layers are nonlinear?', ['Only the last layer', '*The two layers of 8', 'All three layers', 'None of them'], 'Every layer but the last is nonlinear, so the two layers of 8 are.'),
      pick('How does the last layer of a micrograd MLP differ from the others?', ['It has no weights', 'It has no bias', 'It runs twice', '*It is linear'], 'Every layer but the last is nonlinear.'),
    ],
    [
      number('MLP(2, [3, 3, 1]): 2 inputs, two layers of 3 neurons, one output. How many parameters?', 25, 'One weight per input and a bias for each neuron: 3 x (2 + 1) = 9, 3 x (3 + 1) = 12, 1 x (3 + 1) = 4. Total 25.', { derive: true, tolerance: { kind: 'abs', full: 0, half: 3 } }),
      number('MLP(4, [2, 2, 1]): 4 inputs, two layers of 2 neurons, one output. How many parameters?', 19, 'One weight per input and a bias for each neuron: 2 x (4 + 1) = 10, 2 x (2 + 1) = 6, 1 x (2 + 1) = 3. Total 19.', { derive: true, tolerance: { kind: 'abs', full: 0, half: 3 } }),
    ],
    [
      flow('Take a finished network apart, from the largest piece in. What do you find?', [
        ['First', 'Layers in a row, each feeding the next.', 'An MLP', 'bp-f21'],
        ['Then', 'Neurons that all see the same inputs.', 'A Layer', 'bp-f21'],
        ['Finally', 'One weight per input, and a bias.', 'A Neuron', 'bp-f17'],
      ], ['A loss function'], 'An MLP is a list of Layers, a Layer is a list of Neurons, and a Neuron holds weights and a bias.'),
      flow('You write a network yourself, smallest piece first. What does each piece hold?', [
        ['First: Neuron', 'The smallest piece.', 'A weight per input, and a bias', 'bp-f17'],
        ['Then: Layer', 'Built from the piece before.', 'A list of neurons', 'bp-f21'],
        ['Finally: MLP', 'Built from the piece before.', 'A list of layers', 'bp-f21'],
      ], ['A list of losses'], 'A Neuron has weights and a bias, a Layer is a list of Neurons, and an MLP is a list of Layers.'),
    ],
  ],
  'check-train-it': [
    [
      pick('A parameter\'s gradient is positive. What does the demo\'s update do to its value?', ['*Makes it a little smaller', 'Makes it a little larger', 'Sets it to zero', 'Leaves it as it is'], 'Each parameter changes by minus the learning rate times its gradient, so it moves against the gradient.'),
      pick('What does the learning rate do in the demo\'s update?', ['It counts the steps', 'It clears the gradients', '*It scales how far each parameter moves', 'It chooses the number of layers'], 'The update is minus the learning rate times the gradient, so the learning rate scales the step.'),
    ],
    [
      flow('What is each part of one training step good for? Put the parts in the demo\'s order.', [
        ['First', 'Run the model and compute the loss.', 'Measure how wrong the model is', 'bp-f24'],
        ['Then', 'model.zero_grad()', 'Wipe out the old gradients', 'bp-f25'],
        ['Next', 'total_loss.backward()', 'Work out every new gradient', 'bp-f24'],
        ['Finally', 'p.data -= learning_rate * p.grad', 'Nudge the parameters', 'bp-f24'],
      ], ['Start again with a new network'], 'Loss, zero_grad, backward, update: every step in the demo runs in that order.'),
      flow('Put the lines of one training step in the order the demo runs them.', [
        ['First', 'Without a loss there is nothing to go back from.', 'total_loss is computed', 'bp-f24'],
        ['Then', 'Old gradients would pile up.', 'model.zero_grad()', 'bp-f25'],
        ['Next', 'Every parameter gets its gradient.', 'total_loss.backward()', 'bp-f24'],
        ['Finally', 'The parameters move against their gradients.', 'p.data is updated', 'bp-f24'],
      ], ['p.grad = p.data'], 'Forward to the loss, clear the gradients, backward, then the update.'),
    ],
    [
      pick('What does micrograd\'s demo train?', ['A model that writes names', '*A binary classifier with 2 layers', 'A translator', 'A model that draws pictures'], 'The demo trains a 2-layer MLP binary classifier.'),
      pick('Which optimizer moves the parameters in micrograd\'s demo?', ['Adam', 'AdamW', 'None: they stay fixed', '*SGD'], 'The demo uses a max-margin loss and SGD.'),
    ],
  ],
})
