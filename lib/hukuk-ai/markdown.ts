import Markdown from 'markdown-it';
const md = new Markdown({ html: false, linkify: false, breaks: true });
md.disable(['image', 'link', 'autolink']);
export const renderAnswer = (text: string) => md.render(text);
