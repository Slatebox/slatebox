// What a fetched page, robots.txt or an attached file is read with, by name (page-tasks.mjs): bytes in, words out.
import { PAGE_TASKS } from './page-tasks.mjs'

/** (task, input) → what the task reads; one that cannot be read is a rejected promise. */
export const readApart = async (task, input) => PAGE_TASKS[task](input)
