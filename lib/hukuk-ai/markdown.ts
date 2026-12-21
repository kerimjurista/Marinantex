import Markdown from 'markdown-it';
const md = new Markdown({ html: false, linkify: false, breaks: true });
md.disable(['image', 'link', 'autolink']);
export const renderAnswer = (text: string) => md.render(text);

// Only text tokens can create a link, and the target is always a fixed official law.
md.renderer.rules.text = (tokens,index) => md.utils.escapeHtml(tokens[index].content).replace(
 /(?:Türk Borçlar Kanunu|TBK|HMK|Kabahatler Kanunu)\s*(?:m\.?|madde)?\s*(\d{1,4})(?:\/\d+)?(?:\.\s*madde)?/giu,
 (label,n)=>{
 const name=label.toLocaleLowerCase('tr');
 const law=name.startsWith('hmk')?'6100':name.startsWith('kabahat')?'5326':'6098';
 return '<a class="underline" rel="noopener noreferrer" target="_blank" href="https://www.mevzuat.gov.tr/MevzuatMetin/1.5.'+law+'.htm#:~:text=MADDE%20'+n+'">'+label+'</a>';
 });
