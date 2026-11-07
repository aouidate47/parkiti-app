const fs = require('node:fs');
const path = require('node:path');
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;
const entries = [];
for (const directory of ['src/screens', 'src/components', 'src/navigation']) {
  for (const file of fs.readdirSync(directory).filter(file => file.endsWith('.js'))) {
    const filename = path.join(directory, file);
    const ast = parser.parse(fs.readFileSync(filename, 'utf8'), {sourceType:'module',plugins:['jsx']});
    traverse(ast, {
      JSXText(p) {
        const value = p.node.value.replace(/\s+/g, ' ').trim();
        if (/[A-Za-zÀ-ÿ\u0600-\u06ff]/.test(value)) entries.push({file:filename,line:p.node.loc.start.line,value,kind:'jsx'});
      },
      StringLiteral(p) {
        const value = p.node.value;
        if ((/[A-Za-zÀ-ÿ\u0600-\u06ff]/.test(value) && /\s/.test(value) && !/^(https?:|rgba?\(|[Mm]\d|#)/.test(value)) ||
          p.parent.type === 'JSXAttribute' && ['placeholder','accessibilityLabel','title'].includes(p.parent.name.name) ||
          p.parent.type === 'ObjectProperty' && ['title','label','message','text','subtitle','desc','description','question','answer'].includes(p.parent.key.name)) {
          entries.push({file:filename,line:p.node.loc.start.line,value,kind:'string'});
        }
      },
      TemplateLiteral(p) {
        const value=p.node.quasis.map((q,i)=>q.value.cooked+(i<p.node.expressions.length?`{${i}}`:'')).join('');
        if (/[A-Za-zÀ-ÿ\u0600-\u06ff]/.test(value)&&/\s/.test(value)) entries.push({file:filename,line:p.node.loc.start.line,value,kind:'template'});
      },
    });
  }
}
console.log(JSON.stringify(entries,null,2));
