import {execFileSync} from 'node:child_process';
import {mkdirSync, existsSync, copyFileSync} from 'node:fs';
import {build} from 'esbuild';

const rev = '073c0e4e4b78f440742d1f6ff8ea1ad8e7d52ccb';
const path = 'apps/worker/src/sim';
const dir = `vendor/${rev}`;
const git = (...args) => execFileSync('git', ['-C', dir, ...args], {encoding:'utf8'});
mkdirSync(dir, {recursive:true});
if (!existsSync(`${dir}/.git`)) {
  git('init','-q');
  git('remote','add','origin','https://github.com/phulin/tower-together.git');
}
if (!existsSync(`${dir}/${path}/index.ts`)) {
  git('fetch','--depth=1','--filter=blob:none','origin',rev);
  const files = git('ls-tree','-r','--name-only',rev,path).split('\n').filter(f=>f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.includes('/fixtures/'));
  git('checkout',rev,'--','LICENSE.md',...files);
}
mkdirSync('dist/data',{recursive:true});
copyFileSync(`${dir}/LICENSE.md`,'dist/LICENSE.md');
await build({stdin:{contents:`export {TowerSim} from './${dir}/${path}/index';
  export {TILE_WIDTHS,TILE_COSTS,getTileStarRequirement} from './${dir}/${path}/resources';
  export {GROUND_Y} from './${dir}/${path}/world';`,resolveDir:process.cwd()},bundle:true,format:'esm',outfile:'dist/sim.js'});
for (const name of ['index.html','game.js','style.css']) copyFileSync(name,`dist/${name}`);
