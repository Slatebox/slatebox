// What "Inside a transformer, visually" (catalog plan AI top 10, course 3, 2026-12-05) draws on: the MIT-licensed code
// of LLM Visualization (llm-viz) it shows on code cards, the walkthrough and lesson pages its facts come from, the
// lectures it embeds, and the attribution lines.
//
// Rights (courses-catalog/ai/ai-top10-plan.md, course 3; read again 2026-12-05): llm-viz is ADAPTED under the MIT
// License, "Copyright (c) 2023-2026 Brendan Bycroft" (its LICENSE file; the GitHub API reports MIT). Its README keeps
// the personal homepage (src/homepage/, public/me.jpeg) and third-party assets (fonts and the like) under their own
// rights: none of those is used. Every line on a card is copied from src/llm/GptModel.ts as published
// (raw.githubusercontent.com, read 2026-12-05): scripts/learn-course-sources.mjs fetches the file again and compares
// the lines, so no line is ever retyped. Changes: excerpted (at most 15 consecutive lines a card) and annotated on the
// slate; no line is altered. The walkthrough's own words are not copied: the course writes its own text and keeps one
// quote of 13 words.
// The lectures are 3Blue1Brown's "Deep Learning" chapters 5 to 7, EMBEDDED only through YouTube's own player
// (playableInEmbed true on each watch page, 2026-12-05), starting at the chapter the lesson covers (chapter times
// copied from each official description). Never downloaded, clipped, transcribed or screenshotted; the lesson pages on
// 3blue1brown.com are cited for facts and linked, never copied. Transformer Explainer (Polo Club of Data Science, MIT,
// LICENSE read 2026-12-05) is linked only: nothing of it is adapted.
// Titles are ours: the authors are credited in the attribution lines only, with "Not affiliated with or endorsed by".
import { MIT_NOTICE, VERIFIED } from './ai-code.mjs'

export { MIT_NOTICE, VERIFIED }
export const LLMVIZ_AUTHOR = 'Brendan Bycroft'
export const LLMVIZ_COPYRIGHT = 'Copyright (c) 2023-2026 Brendan Bycroft'
export const LLMVIZ_REPO = 'https://github.com/bbycroft/llm-viz'
export const LLMVIZ_LICENSE = 'https://github.com/bbycroft/llm-viz/blob/main/LICENSE'
export const VIZ_NOT_ENDORSED = 'Not affiliated with or endorsed by Brendan Bycroft or 3Blue1Brown.'
const RAW = 'https://raw.githubusercontent.com/bbycroft/llm-viz/main/'
export const LLMVIZ_README = RAW + 'README.md'
export const LLMVIZ_GPTMODEL = RAW + 'src/llm/GptModel.ts'
export const LLMVIZ_PROGRAM = RAW + 'src/llm/Program.ts'
const WALK = RAW + 'src/llm/walkthrough/'
/** The walkthrough's chapters, as published (the words the facts check against). */
export const WALKTHROUGH = Object.freeze({
  intro: WALK + 'Walkthrough00_Intro.tsx',
  prelim: WALK + 'Walkthrough01_Prelim.tsx',
  embedding: WALK + 'Walkthrough02_Embedding.tsx',
  layerNorm: WALK + 'Walkthrough03_LayerNorm.tsx',
  selfAttention: WALK + 'Walkthrough04_SelfAttention.tsx',
  softmax: WALK + 'Walkthrough05_Softmax.tsx',
  projection: WALK + 'Walkthrough06_Projection.tsx',
  mlp: WALK + 'Walkthrough07_Mlp.tsx',
  transformer: WALK + 'Walkthrough08_Transformer.tsx',
  output: WALK + 'Walkthrough09_Output.tsx',
})
/** 3Blue1Brown's lesson pages for the three embedded chapters (cited for facts and linked; text never copied). */
export const LESSONS = Object.freeze({
  gpt: 'https://www.3blue1brown.com/lessons/gpt',
  attention: 'https://www.3blue1brown.com/lessons/attention',
  mlp: 'https://www.3blue1brown.com/lessons/mlp',
})
export const TRANSFORMER_EXPLAINER = 'https://poloclub.github.io/transformer-explainer/'

/** A code card of llm-viz's GptModel.ts (course-script.mjs exhibit `code`): the lines exactly as the file has them. */
const code = (from, lines, highlight) => Object.freeze({ file: 'llm-viz src/llm/GptModel.ts', url: LLMVIZ_GPTMODEL, from, lines: Object.freeze(lines), highlight: Object.freeze(highlight), copyright: LLMVIZ_COPYRIGHT, license: 'MIT' })

/** Every code card the course draws, by name; a lesson adds its own caption ({ ...VIZ_EXCERPTS.x, caption }). */
export const VIZ_EXCERPTS = Object.freeze({
  vzEmbed: code(351, [
    "    let posArr = new Float32Array(B * T);",
    "    for (let i = 0; i < B; i++) {",
    "        for (let j = 0; j < T; j++) {",
    "            posArr[i * T + j] = j;",
    "        }",
    "    }",
    "    let pos = createBufferTex(gl, 1, B * T, 1);",
    "    writeToBufferTex(gl, pos, posArr);",
    "",
    "    let vocabEmbed = createEmbeddingLayer(layerBuilder, prefix + '.wte', vocabSize, C, inputTokens);",
    "    let posEmbed = createEmbeddingLayer(layerBuilder, prefix + '.wpe', T, C, pos);",
    "    let add = createAddLayer(layerBuilder, vocabEmbed.output, posEmbed.output); // add has shape (C, B * T)",
  ], [354, 360, 361, 362]),
  vzNorm: code(687, [
    "        void main() {",
    "            ivec2 pos = ivec2(gl_FragCoord.xy);",
    "            // Use Welford's algorithm to compute mean and variance",
    "            float mean = 0.0;",
    "            float M2 = 0.0;",
    "            for (int i = 0; i < ${C}; i++) {",
    "                float x = texelFetch(normInput, ivec2(i, pos.y), 0).r;",
    "                float delta = x - mean;",
    "                mean += delta / float(i + 1);",
    "                M2 += delta * (x - mean);",
    "            }",
    "",
    "            normAgg = vec2(mean, 1.0 / sqrt(M2 / float(${C}) + ${normEps}));",
    "        }",
  ], [692, 693, 694, 695, 696, 699]),
  vzAttend: code(492, [
    "            if (tIdxK > tIdxQ) { // # forward attention only",
    "                discard;",
    "            }",
    "",
    "            float a = 0.0;",
    "            for (int i = 0; i < ${A}; i++) {",
    "                float q = texelFetch(qkvOutput, ivec2(i, yOffset + tIdxQ), 0).r;",
    "                float k = texelFetch(qkvOutput, ivec2(i, yOffset + tIdxK), 0).g;",
    "                a += q * k;",
    "            }",
    "",
    "            attnMatrix = a / sqrt(float(${A}));",
  ], [492, 500, 503]),
  vzSoftmax: code(517, [
    "            float m = 0.0;",
    "            for (int i = 0; i <= tIdxY; i++) {",
    "                float p = texelFetch(attnMatrix, ivec2(i, pos.y), 0).r;",
    "                m = max(m, p);",
    "            }",
    "",
    "            // Pass 2 finds the exp sum (shifted by max)",
    "            float a = 0.0;",
    "            for (int i = 0; i <= tIdxY; i++) {",
    "                float p = texelFetch(attnMatrix, ivec2(i, pos.y), 0).r;",
    "                a += exp(p - m);",
    "            }",
    "",
    "            // Store sufficient information to compute/apply the softmax",
    "            attnMatrixAgg = vec2(1.0 / a, m);",
  ], [520, 527, 531]),
  vzMlp: code(636, [
    "        void main() {",
    "            ivec2 pos = ivec2(gl_FragCoord.xy);",
    "            float x = texelFetch(geluInput, pos, 0).r;",
    "            geluOutput = x * 0.5 * (1.0 + tanh(sqrt(2.0 / 3.14159265358) * (x + 0.044715 * x * x * x)));",
    "        }",
    "    `)!;",
    "",
    "    let fcLayer = createLinearLayer(layerBuilder, prefix + '.c_fc', C, C * 4, input);",
    "    let geluPhase = createRenderPhase(gl, geluProg, [mlpGelu], [fcLayer.output], ['geluInput']);",
    "    let projLayer = createLinearLayer(layerBuilder, prefix + '.c_proj', C * 4, C, mlpGelu);",
    "    let addLayer = createAddLayer(layerBuilder, projLayer.output, residual);",
  ], [639, 643, 645, 646]),
  vzStack: code(364, [
    "    let blocks = [];",
    "    let x = add.output;",
    "    for (let i = 0; i < nBlocks; i++) {",
    "        let block = createBlockLayer(layerBuilder, prefix + '.h.' + i, x);",
    "        blocks.push(block);",
    "        x = block.output;",
    "    }",
    "",
    "    let ln_f = createLayerNorm(layerBuilder, prefix + '.ln_f', x);",
    "    let lm_head = createLinearLayer(layerBuilder, 'lm_head', C, vocabSize, ln_f.output, undefined, false);",
    "",
    "    let softmaxFinal = createSoftmaxLayer(layerBuilder, lm_head.output);",
    "",
    "    let copyOutputToInput = createCopyOutputToInputLayer(layerBuilder, softmaxFinal.output, inputTokens);",
  ], [366, 367, 372, 373, 375]),
  vzPick: code(966, [
    "            if (tIdx != u_targetTIdx) {",
    "                discard;",
    "            }",
    "",
    "            int maxVocabI = 0;",
    "            float maxVocabP = 0.0;",
    "            for (int i = 0; i < ${vocabSize}; i++) {",
    "                float p = texelFetch(prevOutput, ivec2(i, pos.y), 0).r;",
    "                if (p > maxVocabP) {",
    "                    maxVocabP = p;",
    "                    maxVocabI = i;",
    "                }",
    "            }",
    "",
    "            currInput = float(maxVocabI);",
  ], [974, 975, 976, 980]),
})

/**
 * A 3Blue1Brown chapter, as the official channel published it (title and publisher exactly as YouTube's oEmbed answers;
 * the player starts at the lesson's chapter). → a video step's media
 */
const lecture = (id, title) => (start, end) => ({ url: `https://www.youtube.com/watch?v=${id}&t=${start}`, title, publisher: '3Blue1Brown', credit: '3Blue1Brown, on YouTube', start, end })
export const VIZ_LECTURES = Object.freeze({
  transformers: lecture('wjZofJX0v4M', 'Transformers, the tech behind LLMs | Deep Learning Chapter 5'),
  attention: lecture('eMlx5fFNoYc', 'Attention in transformers, step-by-step | Deep Learning Chapter 6'),
  facts: lecture('9-Jl0dxWQs8', 'How might LLMs store facts | Deep Learning Chapter 7'),
})
