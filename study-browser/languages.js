const languages = Object.freeze({
  c: 'C', cpp: 'C++', java: 'Java', python: 'Python', rust: 'Rust', flutter: 'Flutter',
  swift: 'Swift', kotlin: 'Kotlin', html: 'HTML', css: 'CSS', javascript: 'JavaScript',
  typescript: 'TypeScript',
});

const isMarkup = language => language === 'html' || language === 'css';

if (typeof module !== 'undefined') module.exports = { languages, isMarkup };
