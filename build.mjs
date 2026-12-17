// 构建脚本：把 three.js 与 src/*.js 内联成单个可双击运行的 index.html
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(root, 'src');

const files = fs.readdirSync(srcDir).filter(f => f.endsWith('.js')).sort();
let game = '';
for (const f of files) {
  game += `\n// ===== ${f} =====\n` + fs.readFileSync(path.join(srcDir, f), 'utf8') + '\n';
}

// three.js：把 ESM 的 export 段改写成全局对象
let three = fs.readFileSync(path.join(root, 'node_modules/three/build/three.module.min.js'), 'utf8');
const m = three.match(/export\s*\{([^}]*)\}\s*;?\s*$/);
if (!m) throw new Error('three: export 段未找到');
const pairs = m[1].split(',').map(s => s.trim()).filter(Boolean).map(s => {
  const p = s.split(/\s+as\s+/);
  return p.length === 2 ? `${p[1]}:${p[0]}` : `${p[0]}:${p[0]}`;
});
three = three.slice(0, m.index) + '\nconst THREE={' + pairs.join(',') + '};\n';

const safe = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

let html = fs.readFileSync(path.join(srcDir, 'index.template.html'), 'utf8');
const inject = (tag, code) => {
  if (!html.includes(tag)) throw new Error('模板缺少占位符 ' + tag);
  html = html.split(tag).join(code);
};
inject('/*__THREE__*/', safe(three));
// 游戏代码套独立作用域：避免与 three 压缩版的顶层短变量名冲突
inject('/*__GAME__*/', '(function(){\n"use strict";\n' + safe(game) + '\n})();');

fs.writeFileSync(path.join(root, 'index.html'), html);
const kb = (Buffer.byteLength(html) / 1024).toFixed(0);
console.log(`built index.html  ${kb} KB  (game ${(Buffer.byteLength(game) / 1024).toFixed(0)} KB, ${files.length} files)`);
