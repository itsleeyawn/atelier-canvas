const { Plugin, Modal, Notice, setIcon } = require("obsidian");

const isImage = n => /^(png|jpe?g|webp|avif|gif|bmp|svg)$/i.test(n.file?.extension);
const gap = 24;

// Convert a sampled RGB bin to perceptual lightness and two color axes.
function oklab(rgb) {
  const [r,g,b] = rgb.map(v => {
    const x = v/255;
    return x <= 0.04045 ? x/12.92 : ((x+0.055)/1.055)**2.4;
  });
  const l = Math.cbrt(.41222147*r + .53633254*g + .05144599*b);
  const m = Math.cbrt(.21190350*r + .68069955*g + .10739696*b);
  const t = Math.cbrt(.08830246*r + .28171884*g + .62997870*b);
  return [
    .21045426*l + .79361779*m - .00407205*t,
    1.97799850*l - 2.42859221*m + .45059371*t,
    .02590404*l + .78277177*m - .80867577*t
  ];
}

function shape(ratio) {
  const ratios = [1/2,9/16,2/3,3/4,4/5,1,5/4,4/3,3/2,16/9,2,21/9,3];
  const distance = r=>Math.abs(Math.log(ratio/r));
  return {
    orientation: ratio<.96 ? 0 : ratio>1.04 ? 2 : 1,
    aspect: ratios.reduce((a,b)=>distance(a)<distance(b)?a:b)
  };
}

// Strong edges measure visual density. Local residuals also pick up fine grain.
function detail(pixels) {
  const gray = new Float32Array(4096);
  for (let i=0;i<gray.length;i++) {
    const k=i*4;
    gray[i]=pixels[k+3]<128 ? NaN : .213*pixels[k]+.715*pixels[k+1]+.072*pixels[k+2];
  }
  let edges=0, grain=0, count=0;
  for (let y=1;y<63;y++) for (let x=1;x<63;x++) {
    const i=y*64+x;
    const v=gray[i], l=gray[i-1], r=gray[i+1], u=gray[i-64], d=gray[i+64];
    const residual=Math.abs(v-(l+r+u+d)/4);
    if (!Number.isFinite(residual)) continue;
    if (Math.max(Math.abs(v-r),Math.abs(v-d))>26) edges++;
    grain+=Math.min(40,residual);
    count++;
  }
  return {density:edges/Math.max(1,count),texture:grain/Math.max(1,count)};
}

function profile(bins,pixels) {
  let squares=0, saturation=0, temperature=0;
  const palette=[];
  let count=0, light=0, weight=0, a=0, b=0;
  for (const [r,g,blue,size] of bins.values()) {
    const [L,A,B] = oklab([r/size,g/size,blue/size]);
    // Give saturated subjects more influence than gray backgrounds.
    const w = size * (.01 + Math.hypot(A,B));
    squares += L*L*size;
    saturation += Math.hypot(A,B)*size;
    temperature += (.45*A+B)*size;
    palette.push({L,A,B,size});
    light += L*size;
    count += size;
    a += A*w;
    b += B*w;
    weight += w;
  }
  if (!count) throw new Error("No visible pixels");
  a /= weight;
  b /= weight;
  const hue = Math.hypot(a,b)<.028 ? 360 : (Math.atan2(b,a)*180/Math.PI+345)%360;
  light /= count;
  return {light,a,b,hue,temperature:temperature/count,saturation:saturation/count,
    contrast:Math.sqrt(Math.max(0,squares/count-light*light)),
    palette:palette.sort((x,y)=>y.size-x.size).slice(0,6), ...detail(pixels)};
}

// Compare several common colors in both directions, weighted by pixel coverage.
function paletteDistance(from,to) {
  let sum=0, total=0;
  for (const p of from) {
    const nearest=Math.min(...to.map(q=>Math.hypot(p.L-q.L,p.A-q.A,p.B-q.B)));
    sum+=nearest*p.size;
    total+=p.size;
  }
  return sum/total;
}

const buckets = {
  temperature: p=>p.temperature<-.022 ? 0 : p.temperature>.022 ? 2 : 1,
  brightness: p=>p.light<.4 ? 0 : p.light>.72 ? 2 : 1,
  saturation: p=>p.saturation<.035 ? 0 : p.saturation>.105 ? 2 : 1,
  contrast: p=>p.contrast<.10 ? 0 : p.contrast>.22 ? 2 : 1,
  orientation: p=>p.orientation,
  aspect: p=>p.aspect,
  density: p=>p.density<.08 ? 0 : p.density>.28 ? 2 : 1,
  texture: p=>p.texture<3 ? 0 : p.texture>10 ? 2 : 1
};
const sortKeys = {spectrum:"hue",byLight:"light",byTemp:"temperature",bySat:"saturation"};

function clusters(images, colors, palette=false) {
  const groups = [];
  for (const image of images) {
    const p = colors.get(image);
    let nearest, best = palette ? .09 : .115;
    for (const group of groups) {
      const distance = palette
        ? Math.max(paletteDistance(p.palette,group.palette),paletteDistance(group.palette,p.palette))
        : Math.hypot(.55*(p.light-group.light),p.a-group.a,p.b-group.b);
      if (distance < best) { nearest=group; best=distance; }
    }
    if (!nearest) {
      nearest = {...p,items:[]};
      groups.push(nearest);
    }
    nearest.items.push(image);
    for (const key of ["light","a","b"]) nearest[key] += (p[key]-nearest[key])/nearest.items.length;
  }
  return groups.map(g=>g.items);
}

// Each rule partitions a set. Lower rules can only place images inside that set.
function arrange(c, images, rules, columns, gap, colors, reverse=false) {
  const left = Math.min(...images.map(n => n.x));
  const top = Math.min(...images.map(n => n.y));
  const width = Math.round(images.reduce((sum,n) => sum + n.width, 0) / images.length);
  const height = n => Math.max(1, Math.round(width*n.height/n.width));
  const limit = columns*width + (columns-1)*gap;

  const groups=rules.filter(r=>buckets[r] || r==="clusters" || r==="palette");
  const sort=sortKeys[rules.find(r=>sortKeys[r])];
  const layout=rules.find(r=>["grid","masonry","map"].includes(r)) || "grid";
  function pack(items,depth) {
    const boxes=[];
    let w=0,h=0;
    function place(box,x,y) {
      boxes.push({box,x,y});
      w=Math.max(w,x+box.w);
      h=Math.max(h,y+box.h);
    }
    const rule=groups[depth];
    if (rule && items.length>1) {
      let parts;
      if (buckets[rule]) {
        const bins=new Map();
        for (const n of items) {
          const key=buckets[rule](colors.get(n));
          if (!bins.has(key)) bins.set(key,[]);
          bins.get(key).push(n);
        }
        parts=[...bins.keys()].sort((a,b)=>a-b).map(k=>bins.get(k));
      } else {
        items.sort((a,b)=>colors.get(a).hue-colors.get(b).hue);
        parts=clusters(items,colors,rule==="palette");
      }
      const gutter=gap+Math.round(width*.35);
      let x=0,y=0;
      for (const part of parts) {
        const box=pack(part,depth+1);
        if (x && x+box.w>limit) { x=0; y=h+gutter; }
        place(box,x,y);
        x+=box.w+gutter;
      }
    } else {
      if (sort) items.sort((a,b)=>(reverse?-1:1)*(colors.get(a)[sort]-colors.get(b)[sort]));
      else if (layout==="map") items.sort((a,b)=>colors.get(b).light-colors.get(a).light);
      const ends=Array(columns).fill(0);
      const range=Math.ceil(items.length/columns)*(width+gap);
      let row=0;
      items.forEach((node,i)=>{
        let col=i%columns;
        if (layout==="masonry") col=ends.indexOf(Math.min(...ends));
        if (layout==="map") col=Math.min(columns-1,Math.floor(colors.get(node).hue*columns/360));
        let y=ends[col];
        if (layout==="grid") {
          if (!col) row=Math.max(...ends);
          y=row;
        } else if (layout==="map" && !sort) {
          y=Math.max(y,Math.round((colors.get(items[0]).light-colors.get(node).light)*range));
        }
        const size=height(node);
        place({node,w:width,h:size},col*(width+gap),y);
        ends[col]=y+size+gap;
      });
    }
    return {w,h,boxes};
  }

  function move(box,x,y) {
    if (box.node) box.node.moveAndResize({x,y,width:box.w,height:box.h});
    else for (const part of box.boxes) move(part.box,x+part.x,y+part.y);
  }
  move(pack(images.slice(),0),left,top);
  c.requestSave();
}

function rulePicker(panel, state, change) {
  const sections = {
    "Group by": {clusters:"Color Clusters",palette:"Palette",temperature:"Temperature",brightness:"Brightness",
      saturation:"Saturation",contrast:"Contrast",orientation:"Orientation",aspect:"Aspect Ratio",
      density:"Visual Density",texture:"Texture"},
    "Layout": {grid:"Grid",masonry:"Masonry",map:"Color Map"}
  };
  const names=sections["Group by"];
  const rules=state.groups;
  panel.createDiv({cls:"atelier-caption",text:"Group"});
  const list=panel.createDiv("atelier-rules");
  const add=panel.createEl("select",{cls:"dropdown atelier-add",attr:{"aria-label":"Add group"}});
  function move(from,to) {
    if (from===to || to<0 || to>=rules.length) return;
    rules.splice(to,0,rules.splice(from,1)[0]);
    render();
    change();
    list.children[to].querySelector("button").focus();
  }
  function options(select,current) {
    for (const [key,name] of Object.entries(names)) {
      if (key===current || !rules.includes(key)) select.createEl("option",{text:name,value:key});
    }
  }
  function render() {
    list.empty();
    rules.forEach((rule,i)=>{
      const row = list.createDiv("atelier-rule");
      if (rules.length>1) {
        const grip = row.createEl("button",{cls:"clickable-icon",attr:{"aria-label":"Drag or use ↑ ↓ to move "+names[rule]}});
        setIcon(grip,"grip-vertical");
        grip.onkeydown = e=>{
          if (!["ArrowUp","ArrowDown"].includes(e.key)) return;
          e.preventDefault();
          e.stopPropagation();
          move(i,i+(e.key==="ArrowUp"?-1:1));
        };
        grip.onpointerdown = e=>{
          if (e.button!==0) return;
          grip.setPointerCapture(e.pointerId);
          const start=e.clientY;
          const centers=Array.from(list.children,r=>r.getBoundingClientRect().top+r.offsetHeight/2);
          let target=i;
          row.addClass("is-moving");
          const clear=()=>{
            row.removeClass("is-moving");
            for (const r of list.children) r.style.transform="";
            grip.onpointermove=grip.onpointerup=grip.onpointercancel=null;
          };
          grip.onpointermove = m=>{
            target=centers.reduce((best,y,j)=>Math.abs(y-m.clientY)<Math.abs(centers[best]-m.clientY)?j:best,i);
            Array.from(list.children).forEach((r,j)=>{
              const index = j<i && j>=target ? j+1 : j>i && j<=target ? j-1 : j;
              r.style.transform="translateY("+(j===i ? m.clientY-start : centers[index]-centers[j])+"px)";
            });
          };
          grip.onpointercancel=clear;
          grip.onpointerup=()=>{ clear(); move(i,target); };
        };
      }
      const select=row.createEl("select",{cls:"dropdown",attr:{"aria-label":"Rule "+(i+1)}});
      options(select,rule);
      select.value=rule;
      select.onchange=()=>{rules[i]=select.value;render();change();};
      {
        const remove=row.createEl("button",{cls:"clickable-icon",attr:{"aria-label":"Remove "+names[rule]}});
        setIcon(remove,"x");
        remove.onclick=()=>{rules.splice(i,1);render();change();};
      }
    });
    add.empty();
    add.createEl("option",{text:"+ Add",value:""});
    options(add);
    add.hidden=rules.length===Object.keys(names).length;
  }
  add.onchange=()=>{if(add.value){rules.push(add.value);render();change();}};
  render();
  function field(key,label,choices) {
    const row=panel.createDiv("atelier-field");
    row.createSpan({text:label,cls:"atelier-caption"});
    const select=row.createEl("select",{cls:"dropdown",attr:{"aria-label":label}});
    for (const [value,text] of Object.entries(choices)) select.createEl("option",{value,text});
    select.value=state[key];
    select.onchange=()=>{state[key]=select.value;direction.disabled=!state.sort;change();};
    return row;
  }
  const row=field("sort","Sort",{"":"None",spectrum:"Hue",byLight:"Brightness",bySat:"Saturation",byTemp:"Temperature"});
  const direction=row.createEl("button",{cls:"clickable-icon",attr:{"aria-label":"Reverse sort order"}});
  direction.disabled=!state.sort;
  const arrow=()=>setIcon(direction,state.reverse?"arrow-down":"arrow-up");
  arrow();
  direction.onclick=()=>{state.reverse=!state.reverse;arrow();change();};
  field("layout","Layout",state.layout ? sections.Layout : {"":"Choose…",...sections.Layout});
}

// Sample local image files in memory. Group similar pixels before ranking colors.
async function sample(app, images, visit) {
  const ctx = document.createElement("canvas").getContext("2d", {willReadFrequently:true});
  ctx.canvas.width = ctx.canvas.height = 64;
  for (const n of images) {
    const bins = new Map();
    const img = new Image();
    img.src = app.vault.getResourcePath(n.file);
    await img.decode();
    ctx.clearRect(0,0,64,64);
    ctx.drawImage(img,0,0,64,64);
    const pixels = ctx.getImageData(0,0,64,64).data;
    for (let i=0; i<pixels.length; i+=4) {
      if (pixels[i+3] < 128) continue;
      const r=pixels[i], g=pixels[i+1], b=pixels[i+2];
      const key = (r>>5)*64 + (g>>5)*8 + (b>>5);
      if (!bins.has(key)) bins.set(key, [0,0,0,0]);
      const bin = bins.get(key);
      bin[0]+=r; bin[1]+=g; bin[2]+=b; bin[3]++;
    }
    if (visit(n,bins,pixels,img.naturalWidth/img.naturalHeight)===false) return;
  }
}

async function colorsOf(app, images) {
  const bins = new Map();
  await sample(app,images,(_,pixels)=>{
    for (const [key,values] of pixels) {
      const sum = bins.get(key) || [0,0,0,0];
      bins.set(key,values.map((v,i)=>v+sum[i]));
    }
  });
  const colors = [];
  for (const [r,g,b,count] of [...bins.values()].sort((a,b)=>b[3]-a[3])) {
    const avg = [r,g,b].map(x=>Math.round(x/count));
    if (colors.every(v=>Math.hypot(...v.map((x,i)=>x-avg[i])) > 60)) colors.push(avg);
    if (colors.length === 5) break;
  }
  return colors.map(rgb => "#" + rgb.map(x=>x.toString(16).padStart(2,"0")).join("").toUpperCase());
}

function styleCrop(el, crop) {
  el.classList.toggle("atelier-crop", !!crop);
  if (crop) {
    el.style.setProperty("--atelier-focus", crop.x + "% " + crop.y + "%");
    el.style.setProperty("--atelier-scale", crop.zoom);
  } else {
    el.style.removeProperty("--atelier-focus");
    el.style.removeProperty("--atelier-scale");
  }
}

class CropModal extends Modal {
  constructor(plugin, view, node) {
    super(plugin.app);
    this.plugin = plugin;
    this.view = view;
    this.node = node;
  }
  onOpen() {
    const {node, plugin, view, contentEl} = this;
    const crop = {...(plugin.crops[view.file.path]?.[node.id] || {x:50,y:50,zoom:1})};
    this.setTitle("Crop image");
    contentEl.createEl("p", {text:"Drag to reposition inside the card. The source image stays unchanged."});
    const frame = contentEl.createDiv("atelier-preview");
    frame.style.aspectRatio = node.width + " / " + node.height;
    frame.style.width = "min(100%, " + (42 * node.width / node.height) + "vh)";
    const img = frame.createEl("img", {attr:{src:this.app.vault.getResourcePath(node.file),draggable:"false"}});
    const label = contentEl.createEl("label",{cls:"atelier-zoom"});
    label.createSpan({text:"Zoom"});
    const slider = label.createEl("input",{attr:{type:"range",min:"1",max:"5",step:"0.01"}});
    slider.value = crop.zoom;
    const value = label.createSpan();
    const draw = () => {
      styleCrop(img,crop);
      value.setText(Math.round(crop.zoom*100)+"%");
    };
    slider.oninput = () => { crop.zoom = Number(slider.value); draw(); };
    draw();
    frame.onpointerdown = e => {
      if (!img.naturalWidth) return;
      frame.setPointerCapture(e.pointerId);
      const scale = crop.zoom * Math.max(frame.clientWidth/img.naturalWidth,frame.clientHeight/img.naturalHeight);
      const shift = (start,delta,excess) => excess < 1 ? start : Math.min(100,Math.max(0,start-100*delta/excess));
      const {x,y} = crop;
      frame.onpointermove = m => {
        crop.x = shift(x,m.clientX-e.clientX,img.naturalWidth*scale-frame.clientWidth);
        crop.y = shift(y,m.clientY-e.clientY,img.naturalHeight*scale-frame.clientHeight);
        draw();
      };
    };
    frame.onlostpointercapture = () => frame.onpointermove = null;
    const actions = contentEl.createDiv("modal-button-container");
    const save = async next => {
      if (!plugin.panes.has(view) || view.canvas?.readonly || view.canvas?.nodes.get(node.id) !== node) return this.close();
      const path = view.file.path;
      const entries = plugin.crops[path] ||= {};
      if (next) entries[node.id] = next;
      else {
        delete entries[node.id];
        for (const pane of plugin.panes.values()) {
          if (pane.canvas.view.file?.path !== path) continue;
          const img = pane.canvas.nodes.get(node.id)?.contentEl?.querySelector("img.atelier-crop");
          if (img) styleCrop(img,null);
        }
      }
      if (!Object.keys(entries).length) delete plugin.crops[path];
      try {
        await plugin.persist();
      } catch {
        new Notice("Could not save this crop. Check vault write access and try again.");
        return;
      }
      plugin.refresh();
      this.close();
    };
    actions.createEl("button",{text:"Reset crop"}).onclick = () => save(null);
    actions.createEl("button",{text:"Cancel"}).onclick = () => this.close();
    actions.createEl("button",{text:"Apply",cls:"mod-cta"}).onclick = () => save(crop);
  }
}

module.exports = class AtelierCanvas extends Plugin {
  persist() {
    return this.saveData({crops:this.crops, arrangements:this.arrangements,position:this.position});
  }

  async onload() {
    const data = await this.loadData() || {};
    // Earlier versions stored the crop map directly.
    this.crops = data.crops || data;
    this.arrangements = data.arrangements || {};
    this.position=data.position;
    this.cache=new WeakMap();
    this.panes = new Map();
    const workspace = this.app.workspace;
    this.addCommand({
      id:"toggle", name:"Toggle moodboard styling in this pane",
      checkCallback: checking => {
        const v = workspace.activeLeaf?.view;
        if (v?.getViewType() !== "canvas") return false;
        if (!checking) {
          this.stopPresentation?.();
          v.containerEl.classList.toggle("atelier-standard");
          this.refresh();
        }
        return true;
      }
    });
    for (const [id,name] of Object.entries({layout:"Arrange images",crop:"Crop image",extract:"Extract palette",present:"Present canvas"})) {
      this.addCommand({id,name,checkCallback:checking=>{
        const pane=this.panes.get(workspace.activeLeaf?.view);
        if (!pane?.enabled(id)) return false;
        if (!checking) pane.actions[id].click();
        return true;
      }});
    }
    const menuItems=(menu,canvas)=>{
      const pane=this.panes.get(canvas?.view);
      if (!pane) return;
      for (const [id,title,icon] of [["layout","Arrange images","layout-grid"],["crop","Crop image","crop"],["extract","Extract palette","palette"]]) {
        if (pane.enabled(id)) menu.addItem(item=>item.setTitle(title).setIcon(icon).setSection("action").onClick(()=>pane.actions[id].click()));
      }
    };
    this.registerEvent(workspace.on("canvas:selection-menu",menuItems));
    this.registerEvent(workspace.on("file-menu",(menu,file,source)=>{
      if (source==="canvas-menu") menuItems(menu,workspace.activeLeaf?.view.canvas);
    }));
    this.registerEvent(this.app.vault.on("rename",(file,old) => {
      let changed = false;
      for (const store of [this.crops,this.arrangements]) {
        for (const path of Object.keys(store)) {
          if (path !== old && !path.startsWith(old+"/")) continue;
          store[file.path+path.slice(old.length)] = store[path];
          delete store[path];
          changed = true;
        }
      }
      if (changed) this.persist();
    }));
    workspace.onLayoutReady(()=>this.sync());
    for (const event of ["layout-change","active-leaf-change","file-open"]) {
      this.registerEvent(workspace.on(event,()=>this.sync()));
    }
  }

  sync() {
    const views = this.app.workspace.getLeavesOfType("canvas").map(l=>l.view);
    for (const [v,pane] of this.panes) {
      if (!views.includes(v) || v.canvas !== pane.canvas) {
        pane.dispose();
        this.panes.delete(v);
      }
    }
    for (const v of views) {
      if (v.canvas?.wrapperEl && v.canvas.canvasControlsEl && !this.panes.has(v)) this.mount(v);
    }
    this.refresh();
  }

  refresh() {
    for (const pane of this.panes.values()) pane.update();
  }

  mount(v) {
    const c = v.canvas, root = c.wrapperEl;
    const rail=c.canvasControlsEl;
    const bar=rail.createDiv("canvas-control-group mod-raised atelier-rail");
    const undoGroup=c.undoBtnEl?.parentElement;
    if (undoGroup?.parentElement===rail) rail.insertBefore(bar,undoGroup);
    const button=(id,icon,text,action)=>{
      const el=bar.createDiv({cls:"canvas-control-item",attr:{role:"button","aria-label":text,"data-tooltip-position":"left"}});
      setIcon(el,icon);
      el.onclick=()=>{if(enabled(id)) action();};
      el.onkeydown=e=>{
        if (e.key==="Enter" || e.key===" ") { e.preventDefault(); e.stopPropagation(); el.click(); }
      };
      return el;
    };
    for (const event of ["pointerdown","mousedown","dblclick","click"]) bar.addEventListener(event,e=>e.stopPropagation());
    const selected = () => [...c.selection].filter(isImage);
    const crop = button("crop","crop","Crop image",()=>{
      const [node] = selected();
      if (node) new CropModal(this,v,node).open();
    });
    let editor;
    const layout = button("layout","layout-grid","Arrange images",()=>{
      if (editor?.matches()) return editor.close();
      editor?.close();
      const picked = selected();
      if (picked.length<2 || c.readonly || !v.file) return;
      const file = v.file;
      const byId = new Map(picked.map(n=>[n.id,n]));
      // Inherit only complete sets, preferring the largest one in a merged selection.
      const saved = this.arrangements[file.path]
        ?.filter(entry=>entry.ids.every(id=>byId.has(id)))
        .sort((a,b)=>b.ids.length-a.ids.length)[0];
      const prior = new Set(saved?.ids);
      const added = picked.filter(n=>!prior.has(n.id)).sort((a,b)=>a.y-b.y || a.x-b.x);
      const images = [...prior].map(id=>byId.get(id)).concat(added);
      const rules=saved?.rules || [];
      const state={
        groups:rules.filter(r=>buckets[r] || r==="clusters" || r==="palette"),
        sort:rules.find(r=>sortKeys[r]) || "",
        reverse:saved?.reverse || false,
        layout:rules.find(r=>["grid","masonry","map"].includes(r)) || ""
      };
      const stack=()=>[...state.groups,state.sort,state.layout].filter(Boolean);
      if (saved && stack().join()!==rules.join()) new Notice("This older stack will use groups first, then one sort and layout when you edit it.");
      let columns = saved?.columns ?? Math.ceil(Math.sqrt(images.length));
      let spacing = saved?.spacing ?? gap;
      const panel = root.createDiv({cls:"atelier-panel",attr:{role:"region","aria-label":"Arrange images"}});
      const matches = ()=>v.file===file && v.canvas===c && !c.readonly &&
        images.length===c.selection.size && images.every(n=>c.selection.has(n) && c.nodes.get(n.id)===n);
      const close = ()=>{
        clearTimeout(timer);
        revision++;
        root.ownerDocument.removeEventListener("keydown",escape,true);
        panel.remove();
        layout.setAttribute("aria-expanded","false");
        editor=null;
      };
      let timer,revision=0;
      const escape=e=>{
        if (e.key==="Escape" && v===this.app.workspace.activeLeaf?.view && !root.ownerDocument.querySelector(".modal-container")) {
          e.preventDefault(); e.stopPropagation(); close(); layout.focus();
        }
      };
      root.ownerDocument.addEventListener("keydown",escape,true);
      editor={matches,close};
      layout.setAttribute("aria-expanded","true");
      for (const event of ["pointerdown","mousedown","dblclick","click","wheel","keydown"]) {
        panel.addEventListener(event,e=>{
          if (e.type==="keydown" && (e.metaKey || e.ctrlKey) && e.key.toLowerCase()==="z") {
            e.preventDefault(); e.stopPropagation(); close();
            if (e.shiftKey) c.redo(); else c.undo();
          } else e.stopPropagation();
        });
      }
      const header = panel.createDiv("atelier-panel-head");
      setIcon(header.createSpan(),"grip-horizontal");
      header.createEl("strong",{text:"Arrange"});
      const anchor=layout.getBoundingClientRect(), bounds=root.getBoundingClientRect();
      panel.style.setProperty("--panel-x",(this.position?.x ?? anchor.left-bounds.left-284)+"px");
      panel.style.setProperty("--panel-y",(this.position?.y ?? Math.min(anchor.top-bounds.top,bounds.height-330))+"px");
      const dismiss = header.createEl("button",{cls:"clickable-icon",attr:{"aria-label":"Close panel"}});
      setIcon(dismiss,"x");
      dismiss.onclick=close;
      header.onpointerdown=e=>{
        if (e.button!==0 || dismiss.contains(e.target)) return;
        header.setPointerCapture(e.pointerId);
        const dx=e.clientX-panel.offsetLeft, dy=e.clientY-panel.offsetTop;
        header.onpointermove=m=>{
          panel.style.setProperty("--panel-x",Math.max(0,Math.min(m.clientX-dx,root.clientWidth-panel.offsetWidth))+"px");
          panel.style.setProperty("--panel-y",Math.max(0,Math.min(m.clientY-dy,root.clientHeight-panel.offsetHeight))+"px");
        };
      };
      header.onlostpointercapture=()=>{
        header.onpointermove=null;
        this.position={x:panel.offsetLeft,y:panel.offsetTop};
        this.persist();
      };
      const body = panel.createDiv("atelier-panel-body");
      const updateLayout=async token=>{
        const valid=()=>token===revision && panel.isConnected && matches();
        if (!valid()) return;
        const rules=stack();
        const colors=new Map();
        try {
          if (rules.some(r=>r!=="grid" && r!=="masonry")) {
            for (const n of images) {
              const file=n.file;
              const stamp=file.stat.mtime;
              let cached=this.cache.get(file);
              if (cached?.stamp!==stamp) {
                await sample(this.app,[n],(_,bins,pixels,ratio)=>{
                  cached={stamp,value:{...shape(ratio),...(bins.size && profile(bins,pixels))}};
                  this.cache.set(file,cached);
                });
              }
              if (!valid()) return;
              if (cached.value.light===undefined && rules.some(r=>!["orientation","aspect","grid","masonry"].includes(r))) throw Error("Transparent image");
              colors.set(n,cached.value);
            }
          }
          if (!valid()) return;
          arrange(c,images,rules,columns,spacing,colors,state.reverse);
          const entries=this.arrangements[file.path] || [];
          const entry={ids:images.map(n=>n.id),rules,reverse:state.reverse,columns,spacing};
          this.arrangements[file.path]=entries.filter(old=>!old.ids.some(id=>byId.has(id))).concat(entry);
          rearrange?.remove();
          await this.persist();
        } catch {
          if (valid()) new Notice("Could not arrange or save. Check image availability and vault write access.");
        }
      };
      const change=()=>{
        if (!state.layout) {
          state.layout="grid";
          body.querySelector('[aria-label="Layout"]').value="grid";
        }
        clearTimeout(timer);
        const token=++revision;
        timer=setTimeout(()=>updateLayout(token),100);
      };
      let rearrange;
      if (saved && added.length) {
        rearrange=panel.createEl("button",{cls:"mod-cta atelier-rearrange",text:"Rearrange "+images.length+" images"});
        rearrange.onclick=change;
      }
      rulePicker(body,state,change);
      function stepper(name,value,max,set) {
        const row=body.createDiv("atelier-field");
        row.createSpan({text:name});
        const step=(icon,label,delta)=>{
          const el=row.createEl("button",{cls:"clickable-icon",attr:{"aria-label":label+" "+name}});
          setIcon(el,icon);
          el.onclick=()=>{input.value=Number(input.value)+delta;input.onchange();};
        };
        step("minus","Decrease",-1);
        const input=row.createEl("input",{attr:{type:"number",min:name==="Columns"?1:0,max,value,"aria-label":name}});
        input.onchange=()=>{
          const num=Math.clamp(Math.round(Number(input.value)),Number(input.min),max);
          input.value=num;
          set(num); change();
        };
        input.onkeydown=e=>{if(e.key==="Enter") input.blur();};
        step("plus","Increase",1);
      }
      stepper("Columns",columns,images.length,n=>columns=n);
      stepper("Gap",spacing,100,n=>spacing=n);
    });
    const extract = button("extract","palette","Extract palette",async()=>{
      const images = selected();
      extracting=true; updateControls();
      try {
        const colors = await colorsOf(this.app,images);
        if (!colors.length) return new Notice("No opaque colors found.");
        if (this.panes.get(v)?.canvas!==c || c.readonly || v.containerEl.hasClass("atelier-standard") ||
            c.selection.size!==images.length || !images.every(n=>c.nodes.get(n.id)===n && c.selection.has(n))) return;
        const x = Math.min(...images.map(n=>n.x));
        let y = Math.max(...images.map(n=>n.y+n.height))+gap;
        const right = x+colors.length*132;
        for (const n of [...c.nodes.values()].sort((a,b)=>a.y-b.y)) {
          if (n.x<right && n.x+n.width>x && n.y<y+84 && n.y+n.height>y && n.getData().type!=="group") y=n.y+n.height+gap;
        }
        const cards = colors.map((text,i)=>{
          const card = c.createTextNode({pos:{x:x+i*132,y},size:{width:120,height:84},text:"`"+text+"`",save:false,focus:false});
          card.setColor(text);
          return card;
        });
        c.deselectAll();
        cards.forEach(card=>c.select(card));
        c.requestSave();
      } catch {
        new Notice("Could not extract colors. Check that the images are available locally.");
      } finally { extracting=false; updateControls(); }
    });
    let extracting=false;
    const present=button("present","play","Present",()=>this.present(v));
    bar.insertBefore(layout,crop);
    const actions={layout,crop,extract,present};
    const enabled=id=>{
      if (v.containerEl.hasClass("atelier-standard") || this.presenting) return false;
      if (id==="present") return true;
      const count=c.selection.size;
      if (!count || c.readonly || [...c.selection].some(n=>!isImage(n) || n.isEditing)) return false;
      return id==="layout" ? count>1 : id==="crop" ? count===1 : !extracting;
    };
    const doubleClick=e=>{
      const nodeEl=e.target.closest(".canvas-node");
      if (!nodeEl || !nodeEl.querySelector(".canvas-node-content.image-embed") || c.readonly || this.presenting || v.containerEl.hasClass("atelier-standard")) return;
      const node=[...c.nodes.values()].find(n=>n.nodeEl===nodeEl);
      if (!node || !isImage(node)) return;
      e.preventDefault(); e.stopPropagation();
      c.selectOnly(node);
      new CropModal(this,v,node).open();
    };
    root.addEventListener("dblclick",doubleClick,true);
    const updateControls = () => {
      const standard = v.containerEl.hasClass("atelier-standard");
      bar.hidden=standard;
      for (const [id,el] of Object.entries(actions)) {
        const disabled=!enabled(id);
        el.classList.toggle("is-disabled",disabled);
        el.setAttribute("aria-disabled",String(disabled));
        el.tabIndex=disabled?-1:0;
      }
      if (editor && (standard || !editor.matches())) editor.close();
    };
    const updateCards = () => {
      const standard=v.containerEl.hasClass("atelier-standard");
      for (const el of root.querySelectorAll(".mod-canvas-color-custom,.atelier-swatch")) {
        const hex = el.style.getPropertyValue("--canvas-color").trim();
        const label = el.querySelector(".markdown-preview-view")?.textContent?.trim();
        const swatch = /^#[a-f0-9]{6}$/i.test(hex) && label?.toLowerCase()===hex.toLowerCase();
        el.classList.toggle("atelier-swatch",!!swatch);
      }
      const crops = !standard && this.crops[v.file?.path];
      if (standard) root.querySelectorAll("img.atelier-crop").forEach(el=>styleCrop(el,null));
      if (crops) for (const [id,crop] of Object.entries(crops)) {
        const img = c.nodes.get(id)?.contentEl?.querySelector(":scope > img");
        if (img) styleCrop(img,crop);
      }
    };
    const update=()=>{updateControls();updateCards();};
    const observer = new MutationObserver(records=>{
      if (records.some(r=>r.type==="childList" && c.canvasEl.contains(r.target))) updateCards();
      if (records.some(r=>r.target===root || r.target===c.canvasEl || r.target.matches(".canvas-node"))) updateControls();
    });
    observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:["class"]});
    this.panes.set(v,{canvas:c,update,actions,enabled,dispose:()=>{
      if (this.presenting===v) this.stopPresentation();
      editor?.close();
      observer.disconnect();
      root.querySelectorAll(".atelier-swatch").forEach(el=>el.removeClass("atelier-swatch"));
      bar.remove();
      root.removeEventListener("dblclick",doubleClick,true);
      root.querySelectorAll("img.atelier-crop").forEach(el=>styleCrop(el,null));
      v.containerEl.classList.remove("atelier-standard");
    }});
  }

  present(v) {
    if (this.stopPresentation) return this.stopPresentation();
    const c = v.canvas, root = c.wrapperEl, doc=root.ownerDocument;
    const previous = {x:c.x,y:c.y,zoom:c.zoom};
    const locked = c.readonly;
    this.presenting = v;
    c.deselectAll();
    c.setReadonly(true);
    root.addClass("atelier-show");
    const stop = () => {
      doc.removeEventListener("keydown",key,true);
      doc.removeEventListener("fullscreenchange",change);
      root.removeClass("atelier-show");
      c.setReadonly(locked);
      c.setViewport(previous.x,previous.y,previous.zoom);
      if (doc.fullscreenElement===root) doc.exitFullscreen();
      this.stopPresentation = this.presenting = null;
      this.refresh();
    };
    const key = e=>{ if (e.key==="Escape") { e.preventDefault(); stop(); } };
    const change = ()=>{ if (doc.fullscreenElement!==root) stop(); else c.zoomToFit(); };
    this.stopPresentation=stop;
    doc.addEventListener("keydown",key,true);
    doc.addEventListener("fullscreenchange",change);
    root.requestFullscreen().catch(()=>{
      if (this.presenting!==v) return;
      c.zoomToFit();
      new Notice("Presenting in this pane. Press Esc to exit.");
    });
  }

  onunload() {
    this.stopPresentation?.();
    for (const pane of this.panes.values()) pane.dispose();
    this.panes.clear();
  }
};
