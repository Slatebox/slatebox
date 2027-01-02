// A library course for developers and curious analysts: how a neural network learns, built up from one number that
// remembers where it came from. Seven lessons on micrograd's own code (a tiny autograd engine and a neural network
// library on top of it), each with its lecture segment embedded, a code card, a prediction or a build, and a knowledge
// check; then a certificate of completion. First of the deep AI track (catalog plan AI-1, 2026-12-05): gradients here,
// then "Build a GPT from scratch", then tokenizers.
//
// Rights (courses-catalog/ai/ai-top10-plan.md, course 2): micrograd's engine.py and nn.py are ADAPTED under the MIT
// License, "Copyright (c) 2020 Andrej Karpathy" (its LICENSE file, read 2026-12-05); every code line is copied from the
// file as published and the full notice travels in the credits and the rights record (catalog-badges.mjs). The
// lectures are EMBEDDED only (ai-code.mjs). The microgpt post and gist carry no license: they are not used. Our own
// title; the author is credited in the attribution line only. "AI" and "neural network" are the subject here, so they
// are the right words.
//
// Every fact names the page it comes from and `check` is a phrase copied from that page (scripts/learn-course-sources.mjs
// fetches it again). The numbers the checks ask for are worked out from the code on the card (the chain rule as
// micrograd's _backward functions apply it), never from memory. Plain words, US spelling.
import { estimateQuestion, slotQuestion, treeQuestion } from './interactions.mjs'
import { backpropScript } from './backprop-from-scratch.script.mjs'
import { MICROGRAD_COPYRIGHT, MICROGRAD_DEMO, MICROGRAD_ENGINE, MICROGRAD_NN, MICROGRAD_REPO, MIT_LICENSE_URL, NOT_ENDORSED, ZERO_TO_HERO_REPO } from './ai-code.mjs'
import { OTHER_QUESTIONS } from './backprop-from-scratch.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

const steps = [
  lesson('derivatives', 'What a derivative tells you', [
    'Nudge an input a tiny bit and watch the output: the derivative is how much the output moves, and which way.',
    'micrograd keeps that number on every value it computes, in a field called grad.',
  ], [
    { id: 'bp-f1', text: 'In micrograd, a Value stores a single scalar number (data) and its gradient (grad).', source: MICROGRAD_ENGINE, check: 'stores a single scalar value and its gradient' },
    { id: 'bp-f2', text: 'A new Value\'s gradient starts at 0.', source: MICROGRAD_ENGINE, check: 'self.grad = 0' },
    { id: 'bp-f3', text: 'For a power, x**n, the backward step multiplies the incoming gradient by n times x to the power n minus 1: the power rule.', source: MICROGRAD_ENGINE, check: 'self.grad += (other * self.data**(other-1)) * out.grad' },
    { id: 'bp-f4', text: 'For a product, each input\'s gradient gets the other input\'s value times the output\'s gradient.', source: MICROGRAD_ENGINE, check: 'self.grad += other.data * out.grad' },
  ]),
  check('check-derivatives', 'Check: what a derivative tells you', [
    { type: 'single', prompt: 'y = a * b with a = 2 and b = -3. After y.backward(), what is a.grad?', choices: ['-3', '2', '-6', '1'], answer: '-3', explain: 'For a product, a\'s gradient is the other input\'s value (b = -3) times the output\'s gradient (1).', factId: 'bp-f4' },
    estimateQuestion('a = Value(3.0), y = a**2, then y.backward(). What is a.grad?', {
      range: [0, 12], unit: 'number', format: 'plain', answer: 6, tolerance: { kind: 'abs', full: 0, half: 1 },
      explain: 'The power rule on the card: 2 times 3 to the power 1, times the output\'s gradient of 1, is 6.', factId: 'bp-f3',
    }),
    estimateQuestion('Same y = a * b with a = 2 and b = -3. What is b.grad?', {
      range: [-5, 5], unit: 'number', format: 'plain', answer: 2, tolerance: { kind: 'abs', full: 0, half: 1 },
      explain: 'The product rule again, the other way: b\'s gradient is a\'s value (2) times the output\'s gradient (1).', factId: 'bp-f4',
    }),
  ]),
  lesson('value-graph', 'A value that remembers where it came from', [
    'Every result in micrograd is a Value that keeps a link to the Values it was made from and the operation that made it.',
    'Follow those links back from the result and you have the whole expression as a graph: that graph is what backpropagation walks.',
  ], [
    { id: 'bp-f5', text: 'A Value remembers the Values it was made from (_prev) and the operation that produced it (_op).', source: MICROGRAD_ENGINE, check: 'self._prev = set(_children)' },
    { id: 'bp-f6', text: 'Adding two Values makes a new Value whose children are the two inputs and whose operation is "+".', source: MICROGRAD_ENGINE, check: 'out = Value(self.data + other.data, (self, other), \'+\')' },
    { id: 'bp-f7', text: 'micrograd builds a graph of scalar values as you compute (directed, with no loops), and runs backpropagation over it.', source: MICROGRAD_REPO, check: 'Implements backpropagation (reverse-mode autodiff) over a dynamically built DAG' },
    { id: 'bp-f8', text: 'The engine is about 100 lines of code and the neural network library about 50.', source: MICROGRAD_REPO, check: 'about 100 and 50 lines of code respectively' },
  ]),
  check('check-value-graph', 'Check: a value that remembers', [
    { type: 'single', prompt: 'What does a Value\'s _prev hold?', choices: ['The Values it was made from', 'Its value one step earlier', 'Its gradient', 'Every Value in the program'], answer: 'The Values it was made from', explain: '_prev is the set of children, the inputs the Value was made from.', factId: 'bp-f5' },
    // the expression as micrograd records it: each result hangs under the operation that used it
    treeQuestion('What does the graph of L = (a * b + c) * f look like: which operation uses e = a * b, and which operation does each input feed?', {
      root: 'L = d * f',
      parents: [
        { id: 'plus-c', label: 'd = e + c' },
        { id: 'times-b', label: 'e = a * b', under: 'plus-c', place: true },
      ],
      cards: [
        { id: 'in-f', label: 'f', under: 'root', factId: 'bp-f5' },
        { id: 'in-c', label: 'c', under: 'plus-c', factId: 'bp-f6' },
        { id: 'in-a', label: 'a', under: 'times-b', factId: 'bp-f5' },
        { id: 'in-b', label: 'b', under: 'times-b', factId: 'bp-f5' },
      ],
      explain: 'Each Value keeps the Values it was made from: L from d and f, d from e and c, e from a and b.', factId: 'bp-f5',
    }),
    estimateQuestion('c = a + b. How many Values does c._prev hold?', {
      range: [0, 5], unit: 'number', format: 'plain', answer: 2, tolerance: { kind: 'abs', full: 0, half: 1 },
      explain: '__add__ makes c with children (self, other): a and b, so _prev holds 2.', factId: 'bp-f6',
    }),
  ]),
  lesson('backprop-by-hand', 'Backprop by hand', [
    'Start at the output, whose gradient is 1, and walk back: each node passes its gradient to its inputs, scaled by the local derivative.',
    'That is the chain rule, one operation at a time. A sum passes the gradient through; a product scales it by the other input.',
  ], [
    { id: 'bp-f9', text: 'For a sum, each input\'s gradient gets the output\'s gradient as it is.', source: MICROGRAD_ENGINE, check: 'other.grad += out.grad' },
    { id: 'bp-f10', text: 'For a product, the second input\'s gradient gets the first input\'s value times the output\'s gradient.', source: MICROGRAD_ENGINE, check: 'other.grad += self.data * out.grad' },
  ]),
  check('check-backprop-by-hand', 'Check: backprop by hand', [
    { type: 'match', prompt: 'What does each operation\'s backward step do to the gradient?', targets: ['Passes it through unchanged', 'Scales it by the other input\'s value', 'Scales it by n times x to the n minus 1'], pairs: [{ item: 'a + b', target: 'Passes it through unchanged', factId: 'bp-f9' }, { item: 'a * b', target: 'Scales it by the other input\'s value', factId: 'bp-f10' }, { item: 'x**n', target: 'Scales it by n times x to the n minus 1', factId: 'bp-f3' }], explain: 'Read the three _backward functions on the cards: +, * and ** each apply their own local derivative.', factId: 'bp-f9' },
    estimateQuestion('a = 2, b = -3, c = 10, f = -2, and L = (a * b + c) * f. After L.backward(), what is a.grad?', {
      range: [-10, 10], unit: 'number', format: 'plain', answer: 6, tolerance: { kind: 'abs', full: 0, half: 1 },
      explain: 'L = d * f gives d.grad = f = -2. The sum passes -2 to e. e = a * b gives a.grad = b * e.grad = -3 * -2 = 6.', factId: 'bp-f10',
    }),
    estimateQuestion('Same expression: what is c.grad?', {
      range: [-10, 10], unit: 'number', format: 'plain', answer: -2, tolerance: { kind: 'abs', full: 0, half: 1 },
      explain: 'd.grad = f = -2, and a sum passes its gradient through unchanged, so c.grad = -2.', factId: 'bp-f9',
    }),
  ]),
  lesson('backward-automatic', 'Make it automatic', [
    'Doing it by hand works for five nodes, not five million. backward() orders the graph so every node is handled after everything that uses it.',
    'One small symbol matters: each step adds to grad with +=, so a value used twice collects both contributions.',
  ], [
    { id: 'bp-f11', text: 'backward() puts the graph in topological order, sets the output\'s gradient to 1, then calls each node\'s _backward in reverse order.', source: MICROGRAD_ENGINE, check: 'for v in reversed(topo):' },
    { id: 'bp-f12', text: 'backward() starts by setting the output\'s own gradient to 1.', source: MICROGRAD_ENGINE, check: 'self.grad = 1' },
    { id: 'bp-f13', text: 'Each _backward adds to grad (+=) rather than setting it, so a Value used twice gets the sum of both contributions.', source: MICROGRAD_ENGINE, check: 'self.grad += out.grad' },
  ]),
  check('check-backward-automatic', 'Check: make it automatic', [
    { type: 'order', prompt: 'What does backward() do, in order?', items: ['Order the graph topologically', 'Set the output\'s grad to 1', 'Call each node\'s _backward, output first'], explain: 'build_topo, then self.grad = 1, then reversed(topo).', factId: 'bp-f11' },
    estimateQuestion('b = a + a, then b.backward(). With micrograd\'s +=, what is a.grad?', {
      range: [0, 5], unit: 'number', format: 'plain', answer: 2, tolerance: { kind: 'abs', full: 0, half: 0.5 },
      explain: 'Both inputs of the sum are a, and each adds 1: a.grad = 2, which is right, since b = 2a.', factId: 'bp-f13',
    }),
    { type: 'truefalse', prompt: 'backward() starts by setting the output\'s own gradient to 1.', answer: true, explain: 'self.grad = 1, then the reverse walk.', factId: 'bp-f12' },
  ]),
  lesson('pytorch', 'The same thing in PyTorch', [
    'micrograd works one number at a time; PyTorch works on whole tensors at once. The chain rule underneath is the same.',
    'micrograd\'s own tests check its gradients against PyTorch\'s.',
  ], [
    { id: 'bp-f14', text: 'micrograd\'s graph only operates over scalar values, so each neuron is chopped into its individual adds and multiplies.', source: MICROGRAD_REPO, check: 'The DAG only operates over scalar values' },
    { id: 'bp-f15', text: 'micrograd\'s neural network library has a PyTorch-like API.', source: MICROGRAD_REPO, check: 'with a PyTorch-like API' },
    { id: 'bp-f16', text: 'micrograd\'s unit tests use PyTorch as a reference to verify the gradients it calculates.', source: MICROGRAD_REPO, check: 'which the tests use as a reference for verifying the correctness of the calculated gradients' },
  ]),
  check('check-pytorch', 'Check: the same thing in PyTorch', [
    { type: 'single', prompt: 'What does micrograd\'s graph operate on?', choices: ['Single scalar values', 'Whole tensors', 'Images', 'Text'], answer: 'Single scalar values', explain: 'The graph only operates over scalar values; PyTorch does the same on tensors.', factId: 'bp-f14' },
    estimateQuestion('All of that in how many lines? Roughly how long is micrograd\'s autograd engine?', {
      scale: 'log', range: [10, 100000], unit: 'number', format: 'count', answer: 100, tolerance: { kind: 'ratio', full: 0.5, half: 2 },
      explain: 'About 100 lines for the engine and about 50 for the neural network library: small enough to read in one sitting.', factId: 'bp-f8',
    }),
    { type: 'single', prompt: 'How does micrograd\'s neural network library feel to use?', choices: ['Like PyTorch', 'Like a spreadsheet', 'Like a database query', 'Like a shell script'], answer: 'Like PyTorch', explain: 'It has a PyTorch-like API.', factId: 'bp-f15' },
  ]),
  lesson('neural-net', 'A neural network from neurons', [
    'A neuron is a weighted sum of its inputs plus a bias, passed through a nonlinearity. A layer is a list of neurons; a network is a list of layers. MLP(3, [4, 4, 1]) means 3 inputs, then layers of 4, 4 and 1 neurons.',
    'Count the weights and biases and you know how many numbers training has to tune.',
  ], [
    { id: 'bp-f17', text: 'A Neuron holds one weight per input and one bias.', source: MICROGRAD_NN, check: 'self.w = [Value(random.uniform(-1,1)) for _ in range(nin)]' },
    { id: 'bp-f18', text: 'A Neuron\'s parameters are its weights plus its bias.', source: MICROGRAD_NN, check: 'return self.w + [self.b]' },
    { id: 'bp-f19', text: 'A Neuron applies ReLU to its weighted sum unless it is told to stay linear.', source: MICROGRAD_NN, check: 'return act.relu() if self.nonlin else act' },
    { id: 'bp-f20', text: 'In an MLP every layer but the last is nonlinear.', source: MICROGRAD_NN, check: 'nonlin=i!=len(nouts)-1' },
    { id: 'bp-f21', text: 'An MLP\'s parameters() gathers the parameters of every layer.', source: MICROGRAD_NN, check: 'return [p for layer in self.layers for p in layer.parameters()]' },
    { id: 'bp-f27', text: 'An MLP\'s layers chain: each layer takes the previous layer\'s outputs as its inputs, so in MLP(3, [4, 4, 1]) each neuron of the second layer has 4 inputs.', source: MICROGRAD_NN, check: 'sz = [nin] + nouts' },
  ]),
  check('check-neural-net', 'Check: a neural network from neurons', [
    { type: 'single', prompt: 'In MLP(3, [4, 4, 1]), which layer has no ReLU?', choices: ['The last layer', 'The first layer', 'Every layer', 'None of them'], answer: 'The last layer', explain: 'Every layer but the last is nonlinear.', factId: 'bp-f20' },
    estimateQuestion('MLP(3, [4, 4, 1]): 3 inputs, two layers of 4 neurons, one output. How many parameters?', {
      range: [0, 100], unit: 'number', format: 'plain', answer: 41, tolerance: { kind: 'abs', full: 0, half: 4 },
      explain: 'Each neuron has one weight per input plus a bias, and each layer\'s inputs are the last layer\'s outputs: 4 x (3 + 1) = 16, 4 x (4 + 1) = 20, 1 x (4 + 1) = 5. Total 41.', factId: 'bp-f17', factIds: ['bp-f27'],
    }),
    slotQuestion('What is the network made of, from the smallest piece out?', {
      slots: [
        { id: 'neuron', label: 'First', caption: 'A Neuron: weights times inputs, plus a bias, then ReLU.' },
        { id: 'layer', label: 'Then', caption: 'A Layer: a list of Neurons that all see the same inputs.' },
        { id: 'mlp', label: 'Finally', caption: 'An MLP: a list of Layers, each feeding the next.' },
      ],
      pieces: [
        { id: 'p-neuron', label: 'Neuron', slot: 'neuron', factId: 'bp-f17' },
        { id: 'p-layer', label: 'Layer', slot: 'layer', factId: 'bp-f21' },
        { id: 'p-mlp', label: 'MLP', slot: 'mlp', factId: 'bp-f21' },
      ],
      decoys: ['Optimizer'],
      explain: 'Neurons make a Layer and Layers make an MLP; parameters() gathers them all.', factId: 'bp-f21',
    }),
  ]),
  lesson('train-it', 'Train it', [
    'Training is a loop: run the network, measure the loss, clear the old gradients, backpropagate, and nudge every parameter against its gradient.',
    'Forget to clear the gradients and they pile up across steps, because every backward step adds with +=.',
  ], [
    { id: 'bp-f22', text: 'zero_grad sets every parameter\'s gradient back to 0.', source: MICROGRAD_NN, check: 'for p in self.parameters(): p.grad = 0' },
    { id: 'bp-f23', text: 'micrograd\'s demo trains a 2-layer MLP binary classifier with a max-margin loss and SGD.', source: MICROGRAD_REPO, check: 'binary classification loss and using SGD for optimization' },
    { id: 'bp-f24', text: 'In the demo\'s loop: forward to get the loss, zero_grad, backward, then update each parameter by minus learning rate times its gradient.', source: MICROGRAD_DEMO, check: 'p.data -= learning_rate * p.grad' },
    { id: 'bp-f25', text: 'The demo calls model.zero_grad() before total_loss.backward() in every step.', source: MICROGRAD_DEMO, check: 'model.zero_grad()' },
    { id: 'bp-f26', text: 'The Backprop Ninja lecture backpropagates by hand through the cross entropy loss, the 2nd linear layer, tanh, batchnorm, the 1st linear layer and the embedding table.', source: ZERO_TO_HERO_REPO, check: 'we backprop through the cross entropy loss, 2nd linear layer, tanh, batchnorm, 1st linear layer, and the embedding table' },
  ]),
  check('check-train-it', 'Check: train it', [
    { type: 'single', prompt: 'Which line updates a parameter in micrograd\'s demo?', choices: ['p.data -= learning_rate * p.grad', 'p.grad -= learning_rate * p.data', 'p.data = p.grad', 'p.grad = 0'], answer: 'p.data -= learning_rate * p.grad', explain: 'Each parameter moves against its gradient, scaled by the learning rate.', factId: 'bp-f24' },
    slotQuestion('What happens in one training step, as the demo runs it?', {
      slots: [
        { id: 'forward', label: 'First', caption: 'Forward: run the model and compute the loss.' },
        { id: 'zero', label: 'Then', caption: 'model.zero_grad(): clear last step\'s gradients.' },
        { id: 'backward', label: 'Next', caption: 'loss.backward(): fill every grad.' },
        { id: 'update', label: 'Finally', caption: 'p.data -= learning_rate * p.grad for every parameter.' },
      ],
      pieces: [
        { id: 'p-forward', label: 'Compute the loss', slot: 'forward', factId: 'bp-f24' },
        { id: 'p-zero', label: 'zero_grad()', slot: 'zero', factId: 'bp-f25' },
        { id: 'p-backward', label: 'backward()', slot: 'backward', factId: 'bp-f24' },
        { id: 'p-update', label: 'Update the parameters', slot: 'update', factId: 'bp-f24' },
      ],
      decoys: ['Set every weight to 0'],
      explain: 'Forward, zero_grad, backward, update: the loop in micrograd\'s demo.', factId: 'bp-f24',
    }),
    // the stretch lecture's order is practice beside its video now (2026-12-10 replay: cross entropy, tanh and batchnorm
    // are never taught here, so it could only be recalled from a list); the badge asks what the lesson taught
    { type: 'single', prompt: 'What loss and optimizer does micrograd\'s demo train its classifier with?', choices: ['A max-margin loss and SGD', 'Cross entropy and Adam', 'Mean squared error and Adam', 'No loss: it only counts mistakes'], answer: 'A max-margin loss and SGD', explain: 'The demo trains a 2-layer MLP binary classifier with a max-margin loss and SGD.', factId: 'bp-f23' },
  ]),
]

export const BACKPROP_FROM_SCRATCH = Object.freeze({
  slug: 'backprop-from-scratch',
  title: 'Backprop from scratch: how a neural network learns',
  summary: 'A course: derivatives, a value that remembers its graph, the chain rule by hand and in code, a neural network from neurons, and a training loop.',
  description: `Seven lessons on a tiny autograd engine and neural network library, each with a code card from the real source, its lecture segment embedded, and a knowledge check. About 90 minutes on the slate, plus about 2 hours of optional lecture segments and an optional stretch lecture. Pass each check to earn a certificate of completion. Code adapted from micrograd (${MICROGRAD_REPO}), ${MICROGRAD_COPYRIGHT}, MIT License (${MIT_LICENSE_URL}); the full notice is in the course credits. Changes: excerpted and annotated on the slate; no line altered. Lectures by Andrej Karpathy, embedded from YouTube. ${NOT_ENDORSED} Course text: CC BY 4.0.`,
  course: {
    title: 'Backprop from scratch: how a neural network learns',
    summary: 'Gradients, the expression graph, the chain rule by hand and in code, a neural network built from neurons, and the training loop, on micrograd\'s own code. Pass each check to earn the badge.',
    level: 'core',
    minutes: 90,
    completion: { passMark: 80 },
    badge: { name: 'Backprop from scratch', color: '#7c3aed', criteria: 'Worked through every lesson and code card and passed each knowledge check at 80%.' },
    recertMonths: 0,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  script: backpropScript(steps),
})
