import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TowerSim, GROUND_Y} from '../dist/sim.js';

test('Baukosten, fehlende Unterstützung, Personen und gespeicherter Aufzug', () => {
  const sim = TowerSim.create('test','Test','perfect-parity');
  const build = (tileType,x,y) => sim.submitCommand({type:'place_tile',tileType,x,y}).accepted;
  assert.equal(build('office',160,GROUND_Y-1),false);
  assert.equal(sim.cash,2_000_000);
  for(let x=160;x<223;x++) assert.ok(build('lobby',x,GROUND_Y));
  assert.equal(sim.cash,1_811_000);
  for(let y=108;y>=104;y--) for(let x=160;x<223;x+=9) assert.ok(build('office',x,y));
  for(let y=109;y>=104;y--) assert.ok(build('elevator',174,y));
  const before=sim.cash;
  for(let i=0;i<3000;i++) sim.step();
  assert.ok(sim.cash>before && sim.currentPopulation>0);
  const restored=TowerSim.fromSnapshot(JSON.parse(JSON.stringify(sim.saveState())));
  assert.equal(restored.cash,sim.cash);
  assert.equal(restored.simTime,sim.simTime);
  assert.deepEqual(restored.queryCell(174,108).carrierInfo,sim.queryCell(174,108).carrierInfo);
  for(let y=103;y>=101;y--){
    for(let x=160;x<223;x+=9) build('office',x,y);
    build('elevator',174,y);
    for(let i=0;i<2600;i++) sim.step();
  }
  assert.ok(sim.currentPopulation>=300);
  assert.equal(sim.starCount,2);
});
