// Índice Armor: objective-first combined-arms controller for battle.training S3.
// Built by Codex (GPT-6) with AI assistance; AI authorship is disclosed in the repo.
// Uses the 12-point mixed direct-fire roster, then assigns each hull a distinct control lane.

const FP = 65536, FULL = 4096, N = 128 * 128;
let hRules, terrain, width, height, side, fields = [], waypointFields = [];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const angleTo = (ax, ay, bx, by) => Math.round(Math.atan2(by - ay, bx - ax) * FULL / (2 * Math.PI)) & (FULL - 1);
const angDiff = (a, b) => { const d = (b - a) & (FULL - 1); return d > FULL / 2 ? d - FULL : d; };
const ix = (x, y) => y * width + x;

class MinHeap {
  constructor() { this.a=[]; }
  push(d,i) { const a=this.a; let k=a.length; a.push([d,i]); while(k) { const p=(k-1)>>1; if(a[p][0]<=d) break; a[k]=a[p]; k=p; } a[k]=[d,i]; }
  pop() { const a=this.a, top=a[0], last=a.pop(); if(a.length) { let k=0; while(true) { let c=2*k+1; if(c>=a.length) break; if(c+1<a.length&&a[c+1][0]<a[c][0]) c++; if(a[c][0]>=last[0]) break; a[k]=a[c]; k=c; } a[k]=last; } return top; }
  get length() { return this.a.length; }
}

function passable(x, y) {
  return x >= 0 && y >= 0 && x < width && y < height && (hRules.terrainSpeed[terrain[ix(x, y)]] || 0) > 0;
}

function nearestPassableTile(x,y) {
  const tx=clamp(Math.floor(x/FP),0,width-1), ty=clamp(Math.floor(y/FP),0,height-1);
  if(passable(tx,ty)) return ix(tx,ty);
  for(let r=1;r<16;r++) for(let dy=-r;dy<=r;dy++) for(let dx=-r;dx<=r;dx++) if((Math.abs(dx)===r||Math.abs(dy)===r)&&passable(tx+dx,ty+dy)) return ix(tx+dx,ty+dy);
  return ix(tx,ty);
}

function distanceField(goal) {
  const d=new Float32Array(N); d.fill(Infinity); d[goal]=0; const heap=new MinHeap(); heap.push(0,goal), dirs=[[1,0],[-1,0],[0,1],[0,-1]];
  while(heap.length) { const [cost,here]=heap.pop(); if(cost!==d[here]) continue; const x=here%width,y=(here/width)|0;
    for(const [dx,dy] of dirs) { const nx=x+dx,ny=y+dy; if(!passable(nx,ny)) continue; const ni=ix(nx,ny), speed=hRules.terrainSpeed[terrain[ni]]||1, next=cost+1/speed; if(next<d[ni]) { d[ni]=next; heap.push(next,ni); } }
  }
  return d;
}

function waypointField(field) {
  const out=new Int32Array(N); out.fill(-1); const dirs=[[1,0],[-1,0],[0,1],[0,-1]];
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    if(!passable(x,y)) continue;
    const sx=x*FP+FP/2, sy=y*FP+FP/2; let cx=x,cy=y,cursor=ix(x,y),target=-1;
    for(let step=0;step<5;step++) {
      let next=cursor;
      for(const [dx,dy] of dirs) { const nx=cx+dx,ny=cy+dy; if(passable(nx,ny)&&field[ix(nx,ny)]<field[next]) next=ix(nx,ny); }
      if(next===cursor) break;
      const tx=(next%width)*FP+FP/2, ty=Math.floor(next/width)*FP+FP/2, count=Math.ceil(Math.hypot(tx-sx,ty-sy)/(FP*0.5)); let clear=true;
      for(let s=1;s<=count;s++) { const t=s/count; if(!passable(Math.floor((sx+(tx-sx)*t)/FP),Math.floor((sy+(ty-sy)*t)/FP))) {clear=false;break;} }
      if(!clear) break;
      target=next; cursor=next; cx=next%width; cy=(next/width)|0;
    }
    out[ix(x,y)]=target;
  }
  return out;
}

function goalForUnit(o,u,claimed) {
  if(!o.objectives?.length) return -1;
  const cell=clamp(Math.floor(u.y/FP),0,height-1)*width+clamp(Math.floor(u.x/FP),0,width-1);
  let best=-1, score=-Infinity;
  for(let j=0;j<o.objectives.length;j++) { const p=o.objectives[j]; if(p.owner===side&&p.state==='held'&&claimed.has(j)) continue;
    if(p.weight>=4&&o.tick<500) continue;
    const route=fields[j]?.[cell]??dist(u.x,u.y,p.x,p.y)/FP, apc=u.kind==='apc'?1.22:1;
    const value=p.weight*apc/(1+route*0.045*(claimed.has(j)?2.8:1)); if(value>score) {score=value;best=j;}
  }
  if(best<0) best=0; claimed.add(best); return best;
}

function moveOrder(u, goalIndex, goal, spec, o) {
  if (!o.canMove || !goal) return {};
  let targetX=goal[0],targetY=goal[1];
  const cx=clamp(Math.floor(u.x/FP),0,width-1),cy=clamp(Math.floor(u.y/FP),0,height-1), waypoint=waypointFields[goalIndex]?.[ix(cx,cy)]??-1;
  if(waypoint>=0){targetX=(waypoint%width)*FP+FP/2;targetY=Math.floor(waypoint/width)*FP+FP/2;}
  let want=angleTo(u.x,u.y,targetX,targetY);
  const offsets=[0,341,-341,683,-683,1024,-1024];
  for(const off of offsets){const a=(want+off)&(FULL-1),rad=a*2*Math.PI/FULL;if(passable(u.x+Math.cos(rad)*FP*1.5,u.y+Math.sin(rad)*FP*1.5)){want=a;break;}}
  const d = angDiff(u.heading, want);
  const steer = clamp(Math.round((d / Math.max(1, spec.turnRate)) * FP), -FP, FP);
  let throttle = Math.abs(d) > 512 ? Math.round(FP * 0.2) : FP;
  if (u.blocked) { throttle = -FP; }
  return { steer, throttle };
}

function pickTarget(u, contacts) {
  const spec = hRules.units[u.kind], max = spec.gun.maxRange || spec.secondary?.maxRange || 8 * FP;
  let target = null, score = -Infinity;
  for (const c of contacts || []) {
    const d = dist(u.x, u.y, c.x, c.y);
    if (d > max) continue;
    const threat = c.kind === "apc" || c.kind === "mbt" || c.kind === "artillery" || c.kind === "missile" ? 1.25 : 1;
    const s = threat * (1.12 - c.hpFrac / (FP * 3)) / (1 + d / Math.max(FP, max));
    if (s > score) { score = s; target = c; }
  }
  return target;
}

globalThis.controller = {
  draft(h) {
    const pick = ["apc", "apc", "mbt", "scout"];
    return pick.length >= h.draft.min && pick.length <= h.draft.max && pick.reduce((n,k)=>n+(h.draft.costs[k]||99),0) <= h.draft.budget ? pick : undefined;
  },
  hello(h) {
    hRules = h.rules; terrain = h.map.terrain; width = h.map.width; height = h.map.height; side = h.side;
    fields=(h.objectives||[]).map(p=>distanceField(nearestPassableTile(p.x,p.y)));
    waypointFields=fields.map(waypointField);
  },
  tick(o) {
    const units = [], claimed = new Set();
    const alive = (o.units || []).filter(u => u.alive).slice().sort((a,b) => ({apc:0,mbt:1,scout:2}[a.kind] ?? 3) - ({apc:0,mbt:1,scout:2}[b.kind] ?? 3));
    for (const u of alive) {
      const spec = hRules.units[u.kind], order = { id: u.id };
      const contact = pickTarget(u, o.contacts);
      const targetIndex=goalForUnit(o,u,claimed), point=o.objectives?.[targetIndex];
      const goal=point ? [point.x,point.y] : [width*FP/2,height*FP/2];
      const distance = contact ? dist(u.x,u.y,contact.x,contact.y) : Infinity;
      // Hold ground in a firing lane; reacquire the objective when no enemy is in range.
      if (o.canMove) {
        if (!contact || distance > (spec.gun.maxRange || 0) * 0.82) Object.assign(order, moveOrder(u, targetIndex, goal, spec, o));
        else order.throttle = 0;
      }
      if (contact) {
        if (spec.gun.mode === "direct") {
          order.aimAt = [contact.x, contact.y];
          const aimed = Math.abs(angDiff(u.turret, angleTo(u.x,u.y,contact.x,contact.y))) <= spec.gun.aimTolerance;
          if (u.reload === 0 && aimed && distance <= spec.gun.maxRange) order.fire = true;
        } else if (spec.gun.mode === "indirect" && u.reload === 0 && distance >= spec.gun.minRange && distance <= spec.gun.maxRange) {
          order.fire = [contact.x, contact.y];
        }
      }
      units.push(order);
    }
    return { units };
  },
};
