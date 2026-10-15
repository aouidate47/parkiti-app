const fs=require('node:fs'),path=require('node:path'),{createRequire,isBuiltin}=require('node:module');
const root=path.resolve(__dirname,'..');let checked=0;const failures=[];
function walk(dir,packageRoot) {
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})) {
    if(['node_modules','.git','.expo','tests','dist'].includes(entry.name))continue;
    const full=path.join(dir,entry.name);
    if(entry.isDirectory()){walk(full,fs.existsSync(path.join(full,'package.json'))?full:packageRoot);continue;}
    if(!/\.(?:js|cjs)$/.test(entry.name))continue;
    const code=fs.readFileSync(full,'utf8'),req=createRequire(full),pkg=JSON.parse(fs.readFileSync(path.join(packageRoot,'package.json'),'utf8'));
    for(const match of code.matchAll(/(?:from\s*|require\s*\(\s*)["']([^"']+)["']/g)) {
      const spec=match[1];if(isBuiltin(spec))continue;
      // Ignore illustrative require/import lines in comments.
      const line=code.slice(code.lastIndexOf('\n',match.index)+1,match.index);
      if(line.trimStart().startsWith('//')||line.trimStart().startsWith('*'))continue;
      checked++;
      try{req.resolve(spec);}catch{failures.push(path.relative(root,full)+': unresolved '+spec);}
      if(!spec.startsWith('.')) {
        const name=spec.startsWith('@')?spec.split('/').slice(0,2).join('/'):spec.split('/')[0];
        if(!pkg.dependencies?.[name]&&!pkg.devDependencies?.[name])failures.push(path.relative(root,full)+': undeclared '+name);
      }
    }
  }
}
walk(root,root);console.log(JSON.stringify({checked,failures},null,2));process.exitCode=failures.length?1:0;
