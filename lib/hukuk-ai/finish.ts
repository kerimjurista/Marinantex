import { summaryPages } from './summary-pages';
import { withProcedure, type Branch } from '@/lib/mevzuat/topics';
import { cites, lawNote } from '@/lib/mevzuat/cite';
import { ownText, type WritingTask } from './context';
import { formatContract } from './contract';
import { groundChamber, noRuling } from './guard';
import { checkPetition } from './petition-check';
import { groundPetition } from './petition-guard';
import { keepFacts } from './plain';
import { formatReview } from './review';
import { groundTags, plainRoles } from './tags';
import { noticeRejection, plainWording } from './wording';

/** Özette, özetlenen metinde geçmeyen kanun maddesini anan cümle yanıttan çıkar. */
export function groundSummary(answer: string, source: string): string {
  const known = new Set(cites(source).map(({ no, article }) => no + ':' + article));
  return answer
    .split('\n')
    .flatMap((line) => {
      if (!cites(line).some(({ no, article }) => !known.has(no + ':' + article))) return [line];
      // "m. 112" içindeki nokta cümle sonu değildir; cümle yalnız büyük harften önce biter.
      const kept = line.split(/(?<=\p{L}{3,}[.!?]|\)[.!?])\s+(?=\p{Lu})/u).filter((part) => cites(part).every(({ no, article }) => known.has(no + ':' + article))).join(' ');
      return kept.replace(/^[\s\-*•\d.)]+$/u, '') ? [kept] : [];
    })
    .join('\n');
}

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
  const text = raw.replaceAll(lawNote, '').replaceAll(noRuling, '');
  const spoken = prior.flatMap((turn) => [turn.question, turn.answer]);
  if (explain) return keepFacts(explain, groundTags(formatReview(text), [explain]));
  const contract = task === 'contract' ? formatContract(text, [doc, question, ...prior.map((turn) => turn.question)].join('\n')) : null;
  const grounded = groundPetition(groundTags(contract ?? formatReview(text), [doc, question, ...spoken]), task, doc, [question, ...prior.map((turn) => turn.question)]);
  const worded = contract === null && task !== 'summary' && task !== 'editing' ? plainWording(grounded, question, doc) : grounded;
  const own = task === 'summary' && ownText(task, question, doc) ? groundSummary(worded, [doc, question, ...spoken].join('\n')) : task === 'caselaw' ? groundChamber(worded, question) : ['normal', 'legislation', 'risk', 'expand'].includes(task) ? noticeRejection(plainRoles(worded, [doc, question, ...spoken].join('\n'))) : task === 'editing' ? plainRoles(worded, [doc, question, ...spoken].join('\n')) : worded;
  const checked = checkPetition(own, task, question, doc);
  const answer = checked.trim() ? withProcedure(checked, question, doc, branch) : checked;
  return task === 'summary' && answer.trim() ? summaryPages(answer, doc) : answer;
}
