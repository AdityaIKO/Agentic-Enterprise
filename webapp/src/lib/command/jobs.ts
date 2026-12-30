/** What the agents are doing at this moment, for the first page: one entry per running model call. In memory only; a restart empties it. No figures and no
 *  buyer names, only which agent and what kind of work. The list hangs on globalThis because Next can load this file more than once in one server. */
export interface Job { id: number; agent: string; what: string; since: number; desk?: string /* the expert in the content studio (content/studio.ts) */ }
interface Box { next: number; on: Map<number, Job>; last: Record<string, { what: string; at: number }> }
const g = globalThis as unknown as { __kcmasJobs?: Box };
const box = (): Box => (g.__kcmasJobs ??= { next: 1, on: new Map(), last: {} });

/** Model task name -> the desk it belongs to (office/layout.ts) and plain words for it. The first match counts. */
const WORK: [RegExp, string, string, string?][] = [
  [/^command\./, "orchestrator", "Answering you"], [/^rfq\./, "rfq", "Reading an inquiry"], [/^lead\.read/, "rfq", "Reading a buyer's message"], [/^prospect\./, "leads", "Looking for buyers on the web"],
  [/^outreach\.write/, "leads", "Writing a first letter to a lead"], [/^outreach\.review/, "leads", "Checking a letter before you see it"], [/^buyer\.message/, "followup", "Writing to a buyer"], [/^wa\.greet/, "followup", "Preparing the first reply"],
  [/^leads\.reply/, "followup", "Drafting a reply"], [/^leads\.think/, "memory", "Thinking a conversation through"], [/^customer\./, "memory", "Summing up a buyer"], [/^freight\./, "logistics", "Reading a freight offer"],
  [/^market\./, "logistics", "Checking the sea routes"],
  [/^content\.look\.final/, "content", "Looking at the finished posts", "director"], [/^content\.(look|sight)/, "content", "Looking at the pictures", "eye"], [/^idea\./, "content", "Choosing the next post", "idea"], [/^copy\.write/, "content", "Writing the captions", "writer"], [/^copy\.check/, "content", "Reading the captions in every language", "linguist"], [/^(review|revise)\./, "content", "Checking a translation", "linguist"], [/^site\.blog/, "content", "Writing an article"], [/^reliability\./, "orchestrator", "Looking into a system problem"],
  [/^platform\./, "orchestrator", "Writing the weekly report"], [/^redraft\./, "orchestrator", "Making a second try"], [/^polish/, "quote", "Polishing a text"],
];
export function jobOf(task: string): { agent: string; what: string; desk?: string } { const w = WORK.find(([re]) => re.test(task)); return w ? { agent: w[1], what: w[2], ...(w[3] ? { desk: w[3] } : {}) } : { agent: "orchestrator", what: "Working" }; }
/** Notes that work has started; call the returned function when it ends. */
export function jobStart(j: { agent: string; what: string; desk?: string }): () => void {
  const b = box(), id = b.next++; b.on.set(id, { id, ...j, since: Date.now() });
  return () => { if (b.on.delete(id)) b.last[j.agent] = { what: j.what, at: Date.now() }; };
}
export const jobsNow = (): Job[] => [...box().on.values()];
export const lastJob = (agent: string) => box().last[agent];
