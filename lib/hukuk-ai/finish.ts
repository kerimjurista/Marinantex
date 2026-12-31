import { summaryPages } from './summary-pages';
import { withProcedure, type Branch } from '@/lib/mevzuat/topics';
import { lawNote } from '@/lib/mevzuat/cite';
import type { WritingTask } from './context';
import { formatContract } from './contract';
import { groundPetition } from './petition-guard';
import { keepFacts } from './plain';
import { formatReview } from './review';
import { groundTags } from './tags';

/** Yapay zekâ yanıtının kullanıcıya gitmeden önceki denetimi; misafir ve üye yolunda aynıdır. */
export function finishAnswer({ raw, task, question, doc, branch, prior, explain }: {
  raw: string;
  task: WritingTask;
  question: string;
  doc: string;
  branch: Branch;
  prior: { question: string; answer: string }[];
  /** "Müvekkile anlat": sadeleştirilen asıl yanıt. */
  explain?: string;
}): string {
  const text = raw.replaceAll(lawNote, '');
  const spoken = prior.flatMap((turn) => [turn.question, turn.answer]);
  if (explain) return keepFacts(explain, groundTags(formatReview(text), [explain]));
  const contract = task === 'contract' ? formatContract(text, [doc, question, ...prior.map((turn) => turn.question)].join('\n')) : null;
  const grounded = groundPetition(groundTags(contract ?? formatReview(text), [doc, question, ...spoken]), task, doc, [question, ...prior.map((turn) => turn.question)]);
  const answer = grounded.trim() ? withProcedure(grounded, question, doc, branch) : grounded;
  return task === 'summary' && answer.trim() ? summaryPages(answer, doc) : answer;
}
