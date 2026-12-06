'use strict';
const $ = id => document.getElementById(id);
const names = {local:'ComfyUI · Local',runpod_serverless:'Runpod Serverless',runpod:'ComfyUI · Runpod Pod',higgsfield:'Higgsfield'};
const usesComfy = provider => provider === 'local' || provider === 'runpod';
const engineGuides = {
  local: { title: 'Test local ComfyUI', steps: ['Load the sample workflow or import your own.', 'Review or edit the prompt, then choose Generate.', 'Open the finished image in Library.'] },
  runpod_serverless: { title: 'Test Runpod Serverless', steps: ['Save a Runpod API key with generation access in Connections.', 'Enter a prompt and choose an aspect ratio for FLUX.1 Schnell.', 'Review the model price before generating. Open the result in Library.'] },
  runpod: { title: 'Test Runpod Pod', steps: ['Add the HTTPS address of a running ComfyUI pod in Connections.', 'Import a workflow whose models are installed on that pod.', 'Review your pod’s hourly cost, then choose Generate.'] },
  higgsfield: { title: 'Test Higgsfield', steps: ['Connect HUNCH or save a direct API key in Connections.', 'Choose a model and enter a prompt.', 'Check the estimate before you submit the paid generation.'] },
};
let boot, health, workflow, workflowName='', jobs=[], submitting=false, refreshing=false, toastTimer;
let catalog = null;
let catalogError = '';
let modelOperation = 'all';
let modelRuntime = 'all';
const modelRuntimes = [
  { id: 'local', label: 'Local' },
  { id: 'hunch', label: 'HUNCH' },
  { id: 'runpod', label: 'Runpod' },
  { id: 'direct', label: 'Higgsfield API' },
];
const executionOptions = [
  { id: 'local-sd15', name: 'Stable Diffusion 1.5', kind: 'image', operation: 'text-image', runtimes: ['local'], provider: 'local', preset: 'photo', location: 'Local · ComfyUI', description: 'Start with a product photo template on your local GPU.', price: 'Local compute' },
  { id: 'local-comfy', name: 'Local ComfyUI workflow', kind: 'workflow', operation: 'workflows', runtimes: ['local'], provider: 'local', location: 'Local · ComfyUI', description: 'Import a workflow that uses the models installed on your computer.', price: 'Local compute' },
  { id: 'runpod-comfy', name: 'Runpod ComfyUI workflow', kind: 'workflow', operation: 'workflows', runtimes: ['runpod'], provider: 'runpod', location: 'Runpod · GPU Pod', description: 'Import a workflow for the ComfyUI server and models on your running pod.', price: 'Pod hourly rate' },
  { id: 'runpod-flux', name: 'FLUX.1 Schnell', kind: 'image', operation: 'text-image', runtimes: ['runpod'], provider: 'runpod_serverless', location: 'Runpod · Serverless', description: 'Generate one image from a text prompt.', price: '$0.0024 / megapixel', docs: 'https://www.runpod.io/models/black-forest-labs-flux-1-schnell' },
  { id: 'storyboard', name: 'Storyboard', kind: 'workflow', operation: 'workflows', runtimes: ['local', 'hunch', 'runpod'], location: 'Local editor · Generate with Local, HUNCH, or Runpod', description: 'Arrange shots and send stills or clips to Create.', price: 'Free to plan' },
];
const modelOperations = [
  { id: 'text-image', label: 'Text to Image', detail: 'Create a new image from a written prompt.' },
  { id: 'image-image', label: 'Image to Image', detail: 'Edit, restyle, or create variations from an existing image.' },
  { id: 'text-video', label: 'Text to Video', detail: 'Generate a clip from a written prompt.' },
  { id: 'image-video', label: 'Image to Video', detail: 'Animate an image or guide a clip with start and end frames.' },
  { id: 'video-video', label: 'Video to Video', detail: 'Edit, extend, or restyle a source clip.' },
  { id: 'reference-video', label: 'References to Video', detail: 'Guide a new clip with reference media. The accepted inputs depend on the model.' },
  { id: 'motion-transfer', label: 'Motion Transfer', detail: 'Use the movement of a source clip to animate a subject or guide a replacement.' },
  { id: 'image-3d', label: 'Image to 3D', detail: 'Create a 3D asset from an image.' },
  { id: 'workflows', label: 'Special Workflows', detail: 'Character sheets, ad generation, and draft finalization.' },
];
const operationIcons = { all: '▦', 'text-image': '▧', 'image-image': '◈', 'text-video': '▶', 'image-video': '▸', 'video-video': '▣', 'reference-video': '◎', 'motion-transfer': '↝', 'image-3d': '◇', workflows: '✦' };
const byModelName = (a, b) => modelLabel(a).localeCompare(modelLabel(b), undefined, { numeric: true });
let liveEstimate = null;
let expiryTimer;
let preparedShot = '';
let quickComfy = false;
let quickComfyDefault = '';
const comfyCheckpoint = 'v1-5-pruned-emaonly.safetensors';
const comfySizes = { square: [512, 512], portrait: [448, 704], landscape: [704, 448] };
const comfyPresets = [
  { id: 'photo', name: 'Product photo', size: 'square', prompt: 'Editorial product photo of a green notebook on an ivory surface, diffused window light, sharp linen texture, natural shadows, clean composition' },
  { id: 'social', name: 'Social image', size: 'portrait', prompt: 'Vertical lifestyle photograph of a green notebook on a café table beside a ceramic cup, morning light, bold focal point, room for a headline' },
  { id: 'hero', name: 'Landing page hero', size: 'landscape', prompt: 'Wide hero photograph of an olive notebook on the right side of a warm studio desk, quiet negative space on the left, soft sunlight, detail in the cover texture' },
];
const templates = [
  { id: 'product', title: 'Product photo', endpoint: 'higgsfield-ai/soul/v2/standard', fallback: 'soul2', settings: { aspect_ratio: '1:1', resolution: '720p' }, prompt: 'Square product photo of [product] on a warm ivory surface. Soft window lighting, natural shadow, clean background, sharp product details. Leave space for the headline.' },
  { id: 'social', title: 'Portrait social ad', endpoint: 'higgsfield-ai/soul/v2/standard', fallback: 'soul2', settings: { aspect_ratio: '9:16', resolution: '720p' }, prompt: 'Vertical editorial ad for [product] aimed at [audience]. Show the product in use, with a bold focal point and clear space for copy. Use [brand colors] and natural lighting.' },
  { id: 'hero', title: 'Landing page hero', endpoint: 'higgsfield-ai/soul/v2/standard', fallback: 'soul2', settings: { aspect_ratio: '16:9', resolution: '720p' }, prompt: 'Wide hero image for [brand]. Place [product] on the right in a credible real-world setting. Keep the left half visually quiet for the headline and CTA. Use a restrained palette and soft light.' },
  { id: 'type', title: 'Poster with a headline', endpoint: 'ideogram/v4.0', settings: {}, prompt: 'Design a clean print-style poster for [brand] with the exact headline “[headline]”. Strong typographic hierarchy, high contrast, [brand colors], generous margins and one simple product visual.' },
  { id: 'video', title: '3-second product clip', endpoint: 'kling-video/v4.0-flash/text-to-video', fallback: 'kling4flash', settings: { duration: 3, aspect_ratio: '9:16', resolution: '720p' }, prompt: 'A 3-second vertical clip of [product] on a studio pedestal. A single smooth push-in reveals the texture as a soft highlight moves across the surface. Keep the product shape and placement consistent.' },
  { id: 'campaign', title: '2K campaign visual', endpoint: 'kling-image/v4.0/text-to-image', settings: { resolution: '2k', aspect_ratio: '4:3' }, prompt: 'Create a campaign visual for [product] for [audience]. Convey [main benefit] with one clear visual idea, match [brand colors], and reserve a clean area for the call to action.' },
];
const presetStorageKey = 'vico-higgsfield-presets-v1';
let customPresets = [];
try {
  const saved = JSON.parse(localStorage.getItem(presetStorageKey) || '[]');
  if (Array.isArray(saved)) customPresets = saved.filter(item => item && typeof item.id === 'string' &&
    typeof item.title === 'string' && typeof item.prompt === 'string' && typeof item.endpoint === 'string');
} catch { /* The built-in presets are still available. */ }
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = value => value == null ? '—' : '$'+Number(value).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});
const date = value => value ? new Date(value).toLocaleString([], {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}) : 'Not yet synced';
const safeURL = url => {try {const p=new URL(url,location.origin); return p.origin===location.origin || p.protocol==='https:' || (p.protocol==='http:'&&['127.0.0.1','localhost'].includes(p.hostname)) ? p.href : '#';} catch{return '#';}};
let marketingBrief = null;
const active = j => ['submitting','queued','running','in_progress'].includes(j.status);
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,6500);}
async function api(path,body){const response=await fetch(path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json','X-Studio-Token':boot.token},body:body===undefined?undefined:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw new Error(data.error||'Request failed');return data;}
function page(name){if(!$('page-'+name))name='create';document.querySelectorAll('.page').forEach(p=>p.hidden=p.id!=='page-'+name);document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===name||name==='storyboard'&&b.dataset.page==='models'));$('page-label').textContent={create:'Create',comfy:'ComfyUI',models:'Models',storyboard:'Storyboard',jobs:'Generations',gallery:'Library',balances:'Balances & usage',connections:'Connections'}[name];history.replaceState(null,'','#'+name);}
function badge(state,label){return `<span class="badge ${esc(state)}">${esc(label||state.replaceAll('_',' '))}</span>`;}
function renderProviders(){const cfg=boot.config;const local=health?.local;const rp=health?.runpod;const cloud=health?.remote;const hf=cfg.hunch_key_saved||cfg.hf_key_saved;const rows=[
 {id:'local',letter:'C',color:'mint',name:'ComfyUI Local',state:local?.state||'checking',label:local?.state==='online'?'Connected':local?.state==='offline'?'Offline':'Checking',value:local?.state==='online'?(local.gpu?.match(/RTX\s+\d+[^:]*/)?.[0]?.trim()||'GPU connected'):'Your computer',unit:local?.vram_total?`${(local.vram_total/2**30).toFixed(0)} GB`:'',sub:local?.state==='online'?`${local.running} running · ${local.pending} queued · ComfyUI ${local.version}`:'Start ComfyUI to connect'},
 {id:'higgsfield',letter:'H',color:'lavender',name:'Higgsfield',state:hf?'configured':'not_connected',label:cfg.hunch_key_saved?'Via HUNCH':hf?'Key saved':'Not connected',value:money(cfg.hf_balance),unit:cfg.hf_balance==null?'Balance not recorded':'Recorded balance',sub:cfg.hf_balance==null?'Image & video models via API':`Manual · updated ${date(cfg.hf_balance_at)}`},
 {id:'runpod_serverless',letter:'S',color:'peach',name:'Runpod Serverless',state:cfg.runpod_key_saved?'configured':'not_connected',label:cfg.runpod_key_saved?'Key saved':'Not connected',value:'FLUX.1 Schnell',unit:'',sub:'Text to image · pay per generation'},
 {id:'runpod',letter:'R',color:'peach',name:'Runpod Pod',state:cloud?.state==='online'?'connected':rp?.state||'not_connected',label:cloud?.state==='online'?'Pod online':rp?.state==='connected'?'Account connected':'Not connected',value:money(rp?.balance),unit:rp?.balance==null?'Account balance unavailable':'Account balance',sub:rp?.state==='connected'?`${money(rp.hourly)} / hour · ComfyUI ${cloud?.state==='online'?'online':'not connected'}`:'Cloud GPU · bring a ComfyUI pod'}];
 const creationCard = (id) => {
   const current = $('provider').value;
   const runpodCard = id === 'runpod_serverless';
   const target = runpodCard && current === 'runpod' ? 'runpod' : id;
   const row = rows.find(provider => provider.id === target);
   const selected = id !== 'local' && current === target;
   const action = id === 'local' ? 'data-go="comfy"' : `data-provider="${target}" aria-pressed="${selected}"`;
   const title = runpodCard ? 'RunPod' : row.name;
   const caption = runpodCard ? 'Serverless generation or a ComfyUI pod.' : row.sub;
   return `<button type="button" class="provider-card ${selected ? 'selected' : ''}" ${action}>
     <span class="provider-top"><span class="engine-icon ${row.color}" aria-hidden="true">${row.letter}</span><strong>${title}</strong>${badge(row.state,row.label)}</span>
     <span class="provider-value">${esc(row.value)} <small>${esc(row.unit)}</small></span><span class="provider-sub">${esc(caption)}</span>
   </button>`;
 };
 const cloudCard = `<a class="provider-card" href="https://cloud.comfy.org/" target="_blank" rel="noopener noreferrer">
   <span class="provider-top"><span class="engine-icon lavender" aria-hidden="true">☁</span><strong>Comfy Cloud</strong></span>
   <span class="provider-value">Open cloud editor ↗</span><span class="provider-sub">Run workflows in your Comfy Cloud account.</span>
 </a>`;
 $('provider-cards').innerHTML = creationCard('higgsfield') + cloudCard + creationCard('local') + creationCard('runpod_serverless');
 $('balance-cards').innerHTML=rows.filter(r=>r.id!=='runpod_serverless').map(r=>`<div class="provider-card"><div class="provider-top"><span class="engine-icon ${r.color}">${r.letter}</span><strong>${r.id==='runpod'?'Runpod account':r.name}</strong></div><div class="provider-value">${r.id==='local'?'Local compute':esc(r.value)}</div><p class="provider-sub">${r.id==='local'?'No prepaid balance. Electricity costs not tracked.':esc(r.sub)}</p>${r.id==='higgsfield'?'<a class="text-button" href="https://open.higgsfield.ai/billing" target="_blank" rel="noopener noreferrer">Open billing ↗</a>':''}</div>`).join('');
 const pods=rp?.pods||[];$('pods').innerHTML=pods.length?pods.map(p=>`<div class="pod"><div>${esc(p.name||p.id)}<small>${esc(p.id)}</small></div><div>${badge(p.desiredStatus.toLowerCase(),p.desiredStatus)}</div><div>${money(p.costPerHr)} / hr</div></div>`).join(''):`<div class="empty-mini"><span>◈</span><div>${rp?.state==='connected'?'No pods on this account':'Connect Runpod to see your instances'}<p>${esc(rp?.message||'Provisioning and pod controls are available in the Runpod console.')}</p></div></div>`;
 $('comfy-local-state').textContent = local?.state === 'online' ? 'Online' : local?.state === 'offline' ? 'Offline' : 'Checking';
 $('comfy-local-hardware').textContent = local?.state === 'online' ? [local.gpu, local.vram_total ? (local.vram_total / 2 ** 30).toFixed(0) + ' GB VRAM' : '', (local.running || 0) + ' running · ' + (local.pending || 0) + ' queued'].filter(Boolean).join(' · ')
   : local?.state === 'offline' ? 'Start ComfyUI to use the local image templates.' : '';
 $('comfy-pod-state').textContent = cloud?.state === 'online' ? 'Online' : cfg.remote_url ? 'Offline' : 'Setup required';
 updateReady();
}
const currentModel = () => catalog?.models.find(model => model.endpoint === $('model').value);
const seedanceId = 'seedance25-direct';
const choosingSeedance = () => $('model').value === seedanceId;
function modelLabel(model) {
  if (!model.endpoint) return model.name;
  const segments = model.endpoint.split('/');
  const last = segments.at(-1);
  const operation = /^(?:v\d|std$|pro$|fast$|series$)/.test(last) ? segments.slice(-2).join(' · ') : last;
  return model.name + ' · ' + operation.replaceAll('-', ' ');
}
const fieldLabel = key => key.replace(/_urls?$/, match => match === '_url' ? ' URL' : ' URLs').replaceAll('_', ' ').replace(/^./, char => char.toUpperCase());
const fieldType = field => field.type.split(/[ [<|]/)[0].toLowerCase();

function renderField(name, field) {
  const type = fieldType(field);
  const id = 'model-field-' + name;
  let control;
  if (field.options?.length || type === 'boolean') {
    control = document.createElement('select');
    if (!field.required) control.add(new Option('Provider default', ''));
    for (const value of field.options || ['true', 'false']) control.add(new Option(value, value));
  } else if (type === 'array' || type === 'object') {
    control = document.createElement('textarea');
    control.rows = 2;
    control.placeholder = name.endsWith('_urls') ? 'One public HTTPS URL per line' : type === 'array' ? 'JSON array' : 'JSON object';
  } else {
    control = document.createElement('input');
    control.type = name.endsWith('_url') ? 'url' : ['integer', 'number'].includes(type) ? 'number' : 'text';
    if (control.type === 'number') {
      control.step = type === 'integer' ? '1' : 'any';
      if (field.min !== undefined) control.min = field.min;
      if (field.max !== undefined) control.max = field.max;
    }
  }
  control.id = id;
  control.dataset.modelField = name;
  if (field.default != null && !name.endsWith('_urls')) {
    control.value = typeof field.default === 'object' ? JSON.stringify(field.default) : String(field.default);
  }
  const label = document.createElement('label');
  label.htmlFor = id;
  label.textContent = fieldLabel(name) + (field.required ? ' · Required' : '');
  const wrapper = document.createElement('div');
  wrapper.className = 'field';
  wrapper.append(label, control);
  return wrapper;
}

function renderModelFields() {
  const selected = currentModel();
  const legacy = boot.models.find(model => model.id === $('model').value);
  $('legacy-model-fields').hidden = Boolean(selected);
  $('catalog-fields').hidden = !selected;
  $('model-desc').textContent = selected ? (selected.price || 'Live price available for supported settings') : legacy?.description || '';
  if (selected) {
    const required = [];
    const optional = [];
    for (const [name, field] of Object.entries(selected.fields)) {
      if (name !== 'prompt') (field.required ? required : optional).push(renderField(name, field));
    }
    $('required-settings').replaceChildren(...required);
    $('optional-fields').replaceChildren(...optional);
    $('optional-settings').hidden = !optional.length;
    $('optional-settings').open = false;
  } else if (legacy) {
    $('required-settings').replaceChildren();
    $('optional-fields').replaceChildren();
    $('ratio').replaceChildren(...legacy.ratios.map(value => new Option(value)));
    $('resolution').replaceChildren(...legacy.resolutions.map(value => new Option(value)));
    $('duration-field').hidden = legacy.kind !== 'video';
    $('duration').replaceChildren(...(legacy.durations || []).map(value => new Option(value + ' seconds', value)));
    if (legacy.default_duration) $('duration').value = legacy.default_duration;
  }
  syncPromptField();
  resetEstimate();
}

function syncPromptField() {
  const provider = $('provider').value;
  const model = provider === 'higgsfield' ? currentModel() : null;
  $('prompt-field').hidden = Boolean(model && !model.fields.prompt);
  $('prompt').required = model ? model.fields.prompt?.required === true : !usesComfy(provider) || provider === 'local' && quickComfy;
  for (const control of $('catalog-fields').querySelectorAll('[data-model-field]')) control.disabled = !model;
  $('prompt-help').textContent = $('prompt').required ? 'Required' : usesComfy(provider) && $('prompt-node').value
    ? 'Replaces only the selected text node' : 'Optional';
}

function catalogInput(model) {
  const input = {};
  for (const [name, field] of Object.entries(model.fields)) {
    const fieldElement = name === 'prompt' ? $('prompt') : $('model-field-' + name);
    const text = fieldElement.value.trim();
    if (!text) {
      if (field.required) throw new Error('Enter ' + fieldLabel(name).toLowerCase() + '.');
      continue;
    }
    if (!fieldElement.checkValidity()) throw new Error('Check ' + fieldLabel(name).toLowerCase() + '.');
    const type = fieldType(field);
    try {
      if (type === 'boolean') input[name] = text === 'true';
      else if (type === 'integer' || type === 'number') input[name] = Number(text);
      else if (type === 'array' && name.endsWith('_urls') && !text.startsWith('[')) input[name] = text.split(/\r?\n/).map(url => url.trim()).filter(Boolean);
      else if (type === 'array' || type === 'object') input[name] = JSON.parse(text);
      else input[name] = text;
    } catch { throw new Error('Enter valid JSON for ' + fieldLabel(name).toLowerCase() + '.'); }
  }
  return input;
}
function resetEstimate() {
  liveEstimate = null;
  clearTimeout(expiryTimer);
  const costs = {local:['Local compute','Power costs not tracked'],runpod:['Pod hourly billing','Your running pod continues to bill'],runpod_serverless:['Pay per generation','See Runpod for model pricing'],higgsfield:['Not estimated yet','Check the price for your exact settings']};
  const pricing = boot?.runpod_image_pricing;
  const size = pricing?.sizes[$('serverless-ratio').value];
  if (size) costs.runpod_serverless = [money(size[0] * size[1] / 1000000 * pricing.usd_per_megapixel),
    `Estimated · ${size[0]} × ${size[1]} at $0.0024 per megapixel`];
  [$('estimate-value').textContent,$('estimate-note').textContent] = costs[$('provider').value];
  updateReady();
}
function providerChanged() {
  const provider = $('provider').value;
  const comfy = usesComfy(provider);
  $('hf-fields').hidden = provider !== 'higgsfield';
  $('higgsfield-presets').hidden = provider !== 'higgsfield';
  $('higgsfield-costs').hidden = provider !== 'higgsfield';
  $('serverless-fields').hidden = provider !== 'runpod_serverless';
  $('comfy-fields').hidden = !comfy;
  $('quick-comfy').hidden = provider !== 'local';
  $('comfy-size-field').hidden = provider !== 'local' || !quickComfy;
  $('estimate').hidden = provider !== 'higgsfield';
  syncPromptField();
  renderEngineGuide(provider);
  resetEstimate();
  renderProviders();
}
function renderEngineGuide(provider) {
  const guide = engineGuides[provider];
  $('engine-guide-title').textContent = guide.title;
  $('engine-guide-steps').replaceChildren(...guide.steps.map(step => {
    const item = document.createElement('li');
    item.textContent = step;
    return item;
  }));
  $('engine-guide-connect').hidden = provider === 'local';
}
function updateReady() {
  if (!boot) return;
  const provider = $('provider').value;
  let reason = '';
  if (provider === 'higgsfield') {
    if (choosingSeedance() && !boot.config.seedance_configured) reason = 'Set HF_CREDENTIALS in the DistroNow .env.local file, then reload.';
    else if (!choosingSeedance() && !boot.config.hf_key_saved && !boot.config.hunch_key_saved) reason = 'Connect HUNCH or add a Higgsfield API key.';
    if (!reason && !liveEstimate) reason = 'Check the estimated cost to enable Generate.';
  }
  if (provider === 'runpod_serverless' && !boot.config.runpod_key_saved) reason = 'Add a Runpod API key with generation access in Connections.';
  if (provider === 'runpod_serverless' && !boot.runpod_serverless) reason = 'Restart Vico Studio Generation to enable Runpod Serverless.';
  if (usesComfy(provider) && !workflow) reason = 'Import an API-format workflow to get started.';
  if (provider === 'local' && !workflow) reason = 'Choose a quick image template or import a workflow.';
  if (provider === 'runpod' && quickComfy) reason = 'Import a workflow for the models installed on your pod.';
  if (usesComfy(provider) && workflow && marketingBrief && !$('prompt-node').value) reason = 'Choose the text node for the campaign prompt.';
  if (usesComfy(provider) && workflow && preparedShot && $('prompt').value === preparedShot && !$('prompt-node').value) reason = 'Choose the text node for the storyboard shot.';
  if (provider === 'runpod' && !boot.config.remote_url) reason = 'Add a running pod’s ComfyUI URL in Connections.';
  if (provider === 'local' && health?.local.state === 'offline') reason = 'Your local ComfyUI is offline. Start it, then refresh.';
  if (provider === 'runpod' && boot.config.remote_url && health?.remote.state === 'offline') reason = 'The pod’s ComfyUI endpoint is offline. Check Connections.';
  $('generate').disabled = Boolean(reason) || submitting;
  const ready = {local:'Queues this workflow on your local ComfyUI server.',runpod:'Queues the workflow on your connected pod. Pod billing continues while it runs.',runpod_serverless:'Submits one billable Runpod Serverless image request.',higgsfield:'A paid request is submitted when you start generation.'};
  $('generate-note').textContent = reason || ready[provider];
}
function renderJobs(){const filter=$('job-filter').value;const shown=jobs.filter(j=>filter==='all'||filter==='active'&&active(j)||filter==='completed'&&j.status==='completed'||filter==='failed'&&!active(j)&&j.status!=='completed');$('job-count').textContent=jobs.length;
 $('jobs-list').innerHTML=shown.length?shown.map(j=>`<article class="job"><div><h3>${esc(j.model)}</h3><small>${esc(names[j.provider])} · ${date(j.created)}</small>${j.campaign ? '<p>Campaign: ' + esc(j.campaign.title) + '</p>' : ''}<p>${esc(j.prompt||'Imported workflow')}</p>${j.error?`<p class="error">${esc(j.error)}</p>`:''}${j.poll_error?`<p class="error">Status check: ${esc(j.poll_error)}</p>`:''}<div class="job-actions">${j.outputs.map((o,i)=>`<a href="${esc(safeURL(o.url))}" target="_blank" rel="noopener noreferrer">Open output ${i+1} ↗</a>`).join('')}<button class="text-button" data-reuse="${j.id}">Reuse prompt</button></div>${j.estimate_usd != null && j.provider_cost_usd == null ? `<p>Estimate at submission: ${money(j.estimate_usd)}</p>` : j.provider_cost_usd != null ? `<p>Provider-reported cost: ${money(j.provider_cost_usd)}</p>` : ''}<small>Job ${esc(j.request_id||j.id)}</small></div>${badge(j.status)}</article>`).join(''):`<div class="empty"><h2>${jobs.length?'No matching generations':'Your first idea starts here.'}</h2><p>${jobs.length?'Choose another status filter.':'Generations you start in this dashboard will appear here.'}</p><button class="secondary" data-go="create">Create something ↗</button></div>`;
 renderMarketingBrief();
 const last=jobs[0];$('latest-activity').innerHTML=last?`<div class="empty-mini"><span>✧</span><div>${esc(last.model)}<p>${esc(names[last.provider])} · ${date(last.created)}</p></div>${badge(last.status)}</div>`:'<div class="empty-mini"><span>✧</span><div>A fresh canvas<p>Your generations will appear here.</p></div></div>';
 const assets=jobs.filter(j=>j.status==='completed').flatMap(j=>j.outputs.map(o=>({j,o})));$('gallery').innerHTML=assets.length?assets.map(({j,o})=>{const url=esc(safeURL(o.url));return `<article class="asset">${o.kind==='video'?`<video src="${url}" controls preload="metadata"></video>`:o.kind==='audio'?`<audio src="${url}" controls preload="metadata"></audio>`:`<img src="${url}" alt="${esc(j.prompt||j.model)}" loading="lazy">`}<div class="asset-info"><h3>${esc(j.model)}</h3><small>${date(j.created)} · ${esc(names[j.provider])}</small>${j.expires_at?`<small>Provider link expires ${date(j.expires_at)}</small>`:''}<a href="${url}" target="_blank" rel="noopener noreferrer">Open / save original ↗</a></div></article>`;}).join(''):'<div class="empty"><h2>A home for what you make.</h2><p>Your completed images and videos will appear here.</p><button class="secondary" data-go="create">Start creating ↗</button></div>';
}
function populateConnections(){const c=boot.config;for(const [id,key] of [['local-url','local_url'],['remote-url','remote_url'],['hush-url','hush_url'],['hf-auth','hf_auth'],['hf-balance','hf_balance']])$(id).value=c[key]??'';for(const id of ['hf-key','hunch-key','runpod-key','remote-key']){$(id).value='';$(id+'-state').textContent=c[id.replaceAll('-','_')+'_saved']?'Saved / environment':'';$('clear-'+id).checked=false;}}
async function refresh(){if(refreshing)return;refreshing=true;$('refresh').disabled=true;$('sync-label').textContent='Syncing providers…';try{health=await api('/api/status');renderProviders();$('sync-label').textContent='Updated '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});}catch(e){$('sync-label').textContent='Connection check failed';toast(e.message);}finally{refreshing=false;$('refresh').disabled=false;}}
function generationBody() {
  const provider = $('provider').value;
  const model = provider === 'higgsfield' ? currentModel() : null;
  const body = { provider, prompt: $('prompt').value, model: $('model').value,
    ratio: $('ratio').value, resolution: $('resolution').value, duration: Number($('duration').value),
    serverless_ratio: $('serverless-ratio').value, workflow: usesComfy(provider) ? workflow : null,
    workflow_name: workflowName, prompt_node: $('prompt-node').value, campaign: marketingBrief };
  if (model) {
    body.hf_input = catalogInput(model);
    body.model_label = modelLabel(model);
    body.prompt = body.hf_input.prompt || '';
  }
  return body;
}

function operationsFor(model) {
  if (model.operation) return [model.operation];
  const path = model.endpoint || '';
  if (model.kind === '3d') return ['image-3d'];
  if (/\/(?:ai-influencer|ads-studio|cinema-studio|finalize-draft)(?:\/|$)/.test(path) || path.startsWith('marketing-studio/')) return ['workflows'];
  if (model.kind === 'image') {
    if (/\/(?:edit|image-to-image)(?:\/|$)/.test(path)) return ['image-image'];
    return model.fields?.image_url || model.fields?.image_urls ? ['text-image', 'image-image'] : ['text-image'];
  }
  if (/\/(?:motion-control|motion-transfer|object-swap)(?:\/|$)/.test(path)) return ['motion-transfer'];
  if (/\/(?:video-edit|video-extend|restyle)(?:\/|$)/.test(path)) return ['video-video'];
  if (/\/(?:reference-to-video|video-reference)(?:\/|$)/.test(path)) return ['reference-video'];
  if (/\/(?:image-to-video|first-last-frame|image-reference)(?:\/|$)/.test(path)) return ['image-video'];
  return ['text-video'];
}

function modelCard(model) {
    const required = Object.entries(model.fields || {}).filter(([, field]) => field.required).map(([name]) => fieldLabel(name));
    const price = model.price ? (model.provider || model.id === 'storyboard' || model.price.startsWith('720p test:') ? model.price : 'Published · ' + model.price) : 'Check live estimate';
    const open = model.id === 'storyboard' ? '<button class="secondary" data-go="storyboard">Open storyboard</button>'
      : model.provider ? `<button class="secondary" data-open-engine="${esc(model.provider)}"${model.preset ? ` data-preset="${esc(model.preset)}"` : ''}>Open in Create</button>`
      : model.setupOnly ? ''
      : `<button class="secondary" data-use-model="${esc(model.endpoint || model.id)}">Use model</button>`;
    const icon = model.kind === 'video' ? '▶' : model.kind === 'workflow' ? '≋' : '▧';
    return `<article class="panel model-card"><div class="model-card-top"><span class="engine-icon ${model.kind === 'video' ? 'lavender' : 'mint'}" aria-hidden="true">${icon}</span><span class="model-location">${esc(model.location)}</span></div>
      <h3>${esc(modelLabel(model))}</h3>
      <small>${esc(price)}</small>
      <p>${esc(required.length ? 'Required · ' + required.join(', ') : model.description || 'Model settings in Create')}</p>
      <div class="model-actions">${open}
      ${model.docs ? `<a href="${esc(safeURL(model.docs))}" target="_blank" rel="noopener noreferrer">${model.setupOnly ? 'Open setup' : 'Model docs'} ↗</a>` : ''}</div></article>`;
}

function modelGroup(group, models, connectedCount) {
  const cards = models.map(modelCard);
  const empty = group.id === 'image-3d' && !connectedCount
    ? 'No Image to 3D model is connected.' : 'No models match these filters.';
  return `<section class="model-group" data-operation-group="${group.id}" aria-labelledby="model-group-${group.id}">
    <div class="model-group-header"><h2 id="model-group-${group.id}">${group.label}</h2><span>${models.length}</span></div>
    <p>${group.detail}</p>
    ${cards.length ? `<div class="model-library">${cards.join('')}</div>` : `<p class="panel model-empty">${empty}</p>`}</section>`;
}

function updateModelFilter(container, values, selected, attribute) {
  for (const filter of values) {
    let button = $(attribute + '-' + filter.id);
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.id = attribute + '-' + filter.id;
      button.dataset[attribute] = filter.id;
      $(container).append(button);
    }
    button.setAttribute('aria-pressed', String(filter.id === selected));
    if (attribute === 'operation') {
      button.innerHTML = `<span class="operation-icon" aria-hidden="true">${operationIcons[filter.id]}</span><span>${esc(filter.label)}</span><span class="operation-count">${filter.count}</span>`;
    } else button.textContent = filter.label + ' (' + filter.count + ')';
  }
}

function renderCatalog() {
  const direct = !boot.config.hunch_key_saved && boot.config.hf_key_saved;
  const location = direct ? 'Higgsfield · Direct API' : boot.config.hunch_key_saved ? 'HUNCH · Serverless' : 'HUNCH · Setup required';
  const cloudModels = studioModels().map(model => model.id === seedanceId
    ? { ...model, location: 'Higgsfield · Direct API', runtimes: ['direct'] }
    : { ...model, location, runtimes: [direct ? 'direct' : 'hunch'] });
  const setupWorkflows = (catalog?.unavailable || []).map(model => ({
    ...model, setupOnly: true, kind: 'workflow', operation: 'workflows', location: 'Higgsfield · Separate setup',
    runtimes: ['hunch'], description: 'Uses a separate setup workflow.', price: '',
  }));
  const models = [...cloudModels, ...executionOptions, ...setupWorkflows].sort(byModelName);
  const search = $('model-search').value.trim().toLowerCase();
  const indexed = models.map(model => ({ model, operations: operationsFor(model) }));
  const searchResults = indexed.filter(({ model, operations }) => [modelLabel(model), model.endpoint || model.path || '', model.location, ...modelOperations
    .filter(group => operations.includes(group.id)).map(group => group.label)]
    .some(value => value.toLowerCase().includes(search)));
  const matches = searchResults.filter(({ model }) => modelRuntime === 'all' || model.runtimes.includes(modelRuntime));
  const groups = new Map(modelOperations.map(group => [group.id, matches.filter(item => item.operations.includes(group.id))]));
  const visible = modelOperation === 'all' ? matches : groups.get(modelOperation);
  const status = visible.length + ' matching ' + (visible.length === 1 ? 'option' : 'options');
  const showCatalogStatus = modelRuntime === 'all' || modelRuntime === 'hunch';
  $('catalog-status').textContent = showCatalogStatus && (catalogError || !catalog)
    ? status + ' · ' + (catalogError || 'Connect HUNCH for the full Higgsfield catalog.') : status;
  updateModelFilter('model-runtimes', [{ id: 'all', label: 'All providers', count: searchResults.length }, ...modelRuntimes.map(runtime => ({
    ...runtime, count: searchResults.filter(({ model }) => model.runtimes.includes(runtime.id)).length,
  }))], modelRuntime, 'runtime');
  const filters = [{ id: 'all', label: 'All workflows', count: matches.length }, ...modelOperations.map(group => ({
    ...group, count: groups.get(group.id).length,
  }))];
  updateModelFilter('model-operations', filters, modelOperation, 'operation');
  const sections = modelOperations.filter(group => modelOperation !== 'all' ? group.id === modelOperation
    : groups.get(group.id).length || (!search && group.id === 'image-3d'));
  $('model-library').innerHTML = sections.map(group => modelGroup(group, groups.get(group.id).map(item => item.model),
    indexed.filter(item => item.operations.includes(group.id)).length)).join('') ||
    '<p class="panel model-empty">No models match this search.</p>';
}

function studioModels() {
  if (!catalog) return boot.models;
  return [...catalog.models, ...boot.models.filter(model => model.id === seedanceId)];
}

function populateModelPicker() {
  const previous = $('model').value;
  const options = studioModels();
  const groups = modelOperations.map(group => {
    const optionsGroup = document.createElement('optgroup');
    optionsGroup.label = group.label;
    optionsGroup.append(...options.filter(model => operationsFor(model)[0] === group.id)
      .sort(byModelName).map(model => new Option(modelLabel(model), model.endpoint || model.id)));
    return optionsGroup;
  });
  $('model').replaceChildren(...groups.filter(group => group.children.length));
  if (options.some(model => (model.endpoint || model.id) === previous)) $('model').value = previous;
  else if (catalog?.models.some(model => model.endpoint === 'higgsfield-ai/soul/v2/standard')) $('model').value = 'higgsfield-ai/soul/v2/standard';
  renderPresets(options);
  renderModelFields();
  renderCatalog();
}

function presetModel(template, models = studioModels()) {
  return models.find(model => (model.endpoint || model.id) === template.endpoint)
    || models.find(model => model.id && model.id === template.fallback);
}

function renderPresets(models = studioModels()) {
  const cards = [...customPresets, ...templates].map(template => {
    const model = presetModel(template, models);
    const photo = /^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(template.photo || '') ? template.photo : '';
    const builtIn = templates.includes(template);
    return `<article class="preset-card">
      <button type="button" class="preset-use" data-use-preset="${esc(template.id)}" ${model ? '' : 'disabled'}>
        <span class="preset-preview" ${builtIn ? `data-preset-art="${esc(template.id)}"` : ''} aria-hidden="true">${photo ? `<img alt="" src="${photo}">` : builtIn ? '' : '✦'}</span>
        <span class="preset-info"><strong>${esc(template.title)}</strong><small>${esc(model ? model.name : 'Model connection required')}</small></span>
      </button>
    </article>`;
  });
  $('preset-gallery').innerHTML = cards.join('');
}

async function loadCatalog() {
  const settings = boot.config;
  let result = null;
  let errorMessage = '';
  if (settings.hunch_key_saved) {
    $('catalog-status').textContent = 'Loading HUNCH models…';
    try { result = await api('/api/higgsfield/catalog'); }
    catch { errorMessage = 'Could not load the HUNCH model catalog. Check the connection and refresh.'; }
  }
  if (settings !== boot.config) return;
  if (result || !settings.hunch_key_saved) catalog = result;
  catalogError = errorMessage;
  populateModelPicker();
}

function selectStudioModel(id) {
  $('provider').value = 'higgsfield';
  $('model').value = id;
  renderModelFields();
  providerChanged();
  page('create');
}

const storyboardKey = 'vico-studio-storyboard-v1';
const blankShot = () => ({ title: '', visual: '', motion: '' });
let storyboard = { title: '', provider: 'higgsfield', shots: [blankShot()] };

function loadStoryboard() {
  try {
    const draft = JSON.parse(localStorage.getItem(storyboardKey) || 'null');
    if (draft && Array.isArray(draft.shots) && draft.shots.length) {
      storyboard = {
        title: typeof draft.title === 'string' ? draft.title : '',
        provider: Object.hasOwn(names, draft.provider) ? draft.provider : 'higgsfield',
        shots: draft.shots.map(shot => ({
          title: typeof shot?.title === 'string' ? shot.title : '',
          visual: typeof shot?.visual === 'string' ? shot.visual : '',
          motion: typeof shot?.motion === 'string' ? shot.motion : '',
        })),
      };
    }
  } catch { /* Keep the draft editable if browser storage is unavailable. */ }
  $('storyboard-title').value = storyboard.title;
  const config = boot.config;
  $('storyboard-provider').options[0].textContent = !config.hunch_key_saved && config.hf_key_saved ? 'Higgsfield · Direct API' : 'HUNCH · Higgsfield';
  $('storyboard-provider').value = storyboard.provider;
  renderStoryboard();
}

function saveStoryboard() {
  try {
    localStorage.setItem(storyboardKey, JSON.stringify(storyboard));
    $('storyboard-save').textContent = 'Saved in this browser';
  } catch {
    $('storyboard-save').textContent = 'Browser storage unavailable. Keep this tab open to retain your draft.';
  }
}

function renderStoryboard() {
  const providerHints = {
    higgsfield: 'Uses Soul 2 for stills and Kling 4.0 Flash for clips. Check the live estimate in Create.',
    local: 'Use a local ComfyUI workflow with an editable prompt node.',
    runpod_serverless: 'FLUX.1 Schnell creates still images. Review the estimate in Create.',
    runpod: 'Use a workflow on your Runpod ComfyUI server with an editable prompt node.',
  };
  $('storyboard-provider-help').textContent = providerHints[storyboard.provider];
  $('storyboard-shots').innerHTML = storyboard.shots.map((shot, index) => `
    <article class="panel storyboard-shot" data-shot="${index}">
      <div class="storyboard-shot-heading"><h2>Shot ${index + 1}</h2><div class="model-actions">
        <button type="button" class="text-button" data-shot-action="up" ${index === 0 ? 'disabled' : ''}>Move up</button>
        <button type="button" class="text-button" data-shot-action="down" ${index === storyboard.shots.length - 1 ? 'disabled' : ''}>Move down</button>
        <button type="button" class="text-button" data-shot-action="remove" ${storyboard.shots.length === 1 ? 'disabled' : ''}>Remove</button>
      </div></div>
      <div class="field"><label for="shot-title-${index}">Shot title</label><input id="shot-title-${index}" data-shot-field="title" maxlength="120" value="${esc(shot.title)}"></div>
      <div class="field"><label for="shot-visual-${index}">What’s in the frame?</label><textarea id="shot-visual-${index}" data-shot-field="visual" rows="3" maxlength="15000" placeholder="Wide product shot in a bright studio">${esc(shot.visual)}</textarea></div>
      <div class="field"><label for="shot-motion-${index}">Motion and camera <span>For clips</span></label><textarea id="shot-motion-${index}" data-shot-field="motion" rows="2" maxlength="4800" placeholder="Slow push-in while the product turns">${esc(shot.motion)}</textarea></div>
      <div class="model-actions"><button type="button" class="secondary" data-shot-action="still">Create still</button>
        <button type="button" class="secondary" data-shot-action="clip" ${storyboard.provider === 'runpod_serverless' ? 'hidden' : ''}>Create clip</button></div>
    </article>`).join('');
}

function prepareShot(shot, clip) {
  const visual = shot.visual.trim();
  if (!visual) { toast('Describe what’s in the frame first.'); return; }
  const provider = storyboard.provider;
  if (provider === 'higgsfield') {
    const endpoint = clip ? 'kling-video/v4.0-flash/text-to-video' : 'higgsfield-ai/soul/v2/standard';
    const model = catalog?.models.some(item => item.endpoint === endpoint) ? endpoint : clip ? 'kling4flash' : 'soul2';
    selectStudioModel(model);
    if (clip) {
      const duration = currentModel() ? $('model-field-duration') : $('duration');
      if (duration) duration.value = '3';
    }
  } else {
    $('provider').value = provider;
    providerChanged();
    page('create');
  }
  preparedShot = [visual, clip && shot.motion.trim()].filter(Boolean).join('\n');
  $('prompt').value = preparedShot;
  resetEstimate();
  $('prompt').focus();
  if (usesComfy(provider) && !$('prompt-node').value) toast('Select the workflow text node to use this shot prompt.');
}

$('storyboard-title').addEventListener('input', event => {
  storyboard.title = event.target.value;
  saveStoryboard();
});
$('storyboard-provider').addEventListener('change', event => {
  storyboard.provider = event.target.value;
  saveStoryboard();
  renderStoryboard();
});
$('storyboard-add').addEventListener('click', () => {
  storyboard.shots.push(blankShot());
  saveStoryboard();
  renderStoryboard();
  $('shot-title-' + (storyboard.shots.length - 1)).focus();
});
$('storyboard-shots').addEventListener('input', event => {
  const field = event.target.dataset.shotField;
  if (!field) return;
  const shot = storyboard.shots[event.target.closest('[data-shot]').dataset.shot];
  shot[field] = event.target.value;
  saveStoryboard();
});
$('storyboard-shots').addEventListener('click', event => {
  const button = event.target.closest('[data-shot-action]');
  if (!button) return;
  const action = button.dataset.shotAction;
  const index = Number(button.closest('[data-shot]').dataset.shot);
  if (action === 'still' || action === 'clip') {
    prepareShot(storyboard.shots[index], action === 'clip');
    return;
  }
  if (action === 'remove') storyboard.shots.splice(index, 1);
  else {
    const next = index + (action === 'up' ? -1 : 1);
    [storyboard.shots[index], storyboard.shots[next]] = [storyboard.shots[next], storyboard.shots[index]];
  }
  saveStoryboard();
  renderStoryboard();
});

$('model-search').addEventListener('input', () => { if (boot) renderCatalog(); });
$('reload-model-catalog').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try { await loadCatalog(); }
  finally { button.disabled = false; }
});
$('model-operations').addEventListener('click', event => {
  const button = event.target.closest('[data-operation]');
  if (!button || !boot) return;
  modelOperation = button.dataset.operation;
  renderCatalog();
});
$('model-runtimes').addEventListener('click', event => {
  const button = event.target.closest('[data-runtime]');
  if (!button || !boot) return;
  modelRuntime = button.dataset.runtime;
  renderCatalog();
});
$('model-library').addEventListener('click', event => {
  const action = event.target.closest('[data-open-engine]');
  const engine = action?.dataset.openEngine;
  if (engine) {
    $('provider').value = engine;
    providerChanged();
    page('create');
    if (action.dataset.preset) void loadQuickComfy(comfyPresets.find(preset => preset.id === action.dataset.preset), action, true);
    return;
  }
  const button = event.target.closest('[data-use-model]');
  if (!button) return;
  const group = button.closest('[data-operation-group]').dataset.operationGroup;
  selectStudioModel(button.dataset.useModel);
  if (group === 'image-image' || group === 'image-video') {
    const reference = $('catalog-fields').querySelector('[data-model-field="image_url"], [data-model-field="image_urls"], [data-model-field="first_frame_url"]');
    if (reference) {
      if ($('optional-settings').contains(reference)) $('optional-settings').open = true;
      reference.focus();
    }
  }
});
$('catalog-fields').addEventListener('input', resetEstimate);
$('serverless-ratio').addEventListener('change', resetEstimate);
$('preset-gallery').addEventListener('click', event => {
  const id = event.target.closest('[data-use-preset]')?.dataset.usePreset;
  const template = [...customPresets, ...templates].find(item => item.id === id);
  if (!template) return;
  const model = presetModel(template);
  if (!model) return;
  selectStudioModel(model.endpoint || model.id);
  $('prompt').value = template.prompt;
  for (const [name, value] of Object.entries(template.settings || {})) {
    const control = currentModel() ? $('model-field-' + name) : $(name === 'aspect_ratio' ? 'ratio' : name);
    if (control) control.value = String(value);
  }
  resetEstimate();
  $('prompt').focus();
});

$('add-preset').addEventListener('click', () => {
  const select = $('preset-model');
  select.replaceChildren(...studioModels().filter(model => !model.fields || model.fields.prompt)
    .sort(byModelName).map(model => new Option(modelLabel(model), model.endpoint || model.id)));
  if (Array.from(select.options).some(option => option.value === $('model').value)) select.value = $('model').value;
  $('preset-name').value = '';
  $('preset-prompt').value = $('prompt').value.slice(0, 4000);
  $('preset-image').value = '';
  $('preset-error').textContent = '';
  $('preset-dialog').showModal();
});
$('cancel-preset').addEventListener('click', () => $('preset-dialog').close());

async function presetThumbnail(file) {
  if (!file) return '';
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {
    throw new Error('Choose a PNG, JPEG, or WebP under 12 MB.');
  }
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error('The preview image could not be opened.');
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    const side = Math.min(bitmap.width, bitmap.height);
    canvas.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 320, 320);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally { bitmap.close(); }
}

$('preset-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter;
  if (button.disabled) return;
  const title = $('preset-name').value.trim();
  const prompt = $('preset-prompt').value.trim();
  if (!title || !prompt) {
    $('preset-error').textContent = 'Enter a name and a prompt.';
    return;
  }
  button.disabled = true;
  try {
    const endpoint = $('preset-model').value;
    const photo = await presetThumbnail($('preset-image').files[0]);
    const next = [{ id: crypto.randomUUID(), title, endpoint, prompt, photo }, ...customPresets];
    try { localStorage.setItem(presetStorageKey, JSON.stringify(next)); }
    catch { throw new Error('Could not save this preset. Check that browser storage is enabled and has space.'); }
    customPresets = next;
    renderPresets();
    $('preset-dialog').close();
    toast('Preset saved.');
  } catch (issue) { $('preset-error').textContent = issue.message; }
  finally { button.disabled = false; }
});

function renderCloudCost() {
  const runtime = $('cloud-runtime');
  const seconds = runtime.valueAsNumber;
  if (!runtime.validity.valid || !Number.isFinite(seconds)) {
    $('cloud-cost').textContent = 'Enter 0–3,600 seconds to estimate.';
    return;
  }
  const credits = 0.266 * seconds;
  $('cloud-cost').textContent = `${credits.toFixed(2)} credits · about ${money(credits / 211)}`;
}
$('cloud-runtime').addEventListener('input', renderCloudCost);
renderCloudCost();
document.addEventListener('click',event=>{const nav=event.target.closest('[data-page],[data-go]');if(nav)page(nav.dataset.page||nav.dataset.go);const provider=event.target.closest('[data-provider]');if(provider){$('provider').value=provider.dataset.provider;providerChanged();}const reuse=event.target.closest('[data-reuse]');if(reuse){const job=jobs.find(j=>j.id===reuse.dataset.reuse);$('prompt').value=job.prompt;marketingBrief=job.campaign||null;$('marketing-brief').value='';renderMarketingBrief();resetEstimate();updateReady();page('create');toast('Prompt copied. Choose your provider and workflow before running.');}});
$('provider').addEventListener('change',providerChanged);$('model').addEventListener('change',renderModelFields);['prompt','ratio','resolution','duration'].forEach(id=>$(id).addEventListener('input',resetEstimate));$('job-filter').addEventListener('change',renderJobs);$('refresh').addEventListener('click',refresh);
$('prompt-node').addEventListener('change',()=>{$('prompt-help').textContent=$('prompt-node').value?'Replaces only the selected text node':'Optional note; workflow inputs stay unchanged';if($('prompt-node').value&&!marketingBrief&&(!preparedShot||$('prompt').value!==preparedShot))$('prompt').value=workflow[$('prompt-node').value].inputs.text;updateReady();});
function loadWorkflow(graph, name, quick = false) {
  if (!graph || Array.isArray(graph) || graph.nodes || !Object.keys(graph).length || !Object.values(graph).every(node => node && typeof node.class_type === 'string' && node.inputs && typeof node.inputs === 'object')) {
    throw new Error('Choose the API-format workflow exported by ComfyUI.');
  }
  workflow = graph;
  workflowName = name;
  quickComfy = quick;
  $('workflow-label').textContent = name;
  const textNodes = Object.entries(graph).filter(([, node]) => typeof node.inputs.text === 'string');
  $('prompt-node').replaceChildren(new Option('Keep original workflow prompts', ''), ...textNodes.map(([id, node]) => new Option(`${node._meta?.title || node.class_type} · node ${id}`, id)));
  $('prompt-node-field').hidden = !textNodes.length;
  $('comfy-size-field').hidden = !quick || $('provider').value !== 'local';
  syncPromptField();
  updateReady();
}

$('workflow').addEventListener('change', async () => {
  const file = $('workflow').files[0];
  if (!file) return;
  try {
    if (file.size > 5_000_000) throw new Error('Workflow must be smaller than 5 MB.');
    const graph = JSON.parse(await file.text());
    if ($('workflow').files[0] !== file) return;
    loadWorkflow(graph, file.name);
    toast('Workflow loaded. Choose a text node if you want to replace its prompt.');
  } catch (error) {
    if ($('workflow').files[0] !== file) return;
    workflow = null;
    workflowName = '';
    quickComfy = false;
    $('comfy-size-field').hidden = true;
    $('workflow-label').textContent = 'Import a ComfyUI workflow';
    $('prompt-node-field').hidden = true;
    $('prompt-node').replaceChildren();
    syncPromptField();
    updateReady();
    toast(error.message);
  }
});

async function loadQuickComfy(preset, button, openComposer = false) {
  if (!boot || !preset) return;
  button.disabled = true;
  try {
    const models = await api('/api/models?provider=local');
    if (!models.some(model => model.folder === 'checkpoints' && model.name === comfyCheckpoint)) {
      throw new Error('These templates need the Stable Diffusion 1.5 checkpoint. You can import another workflow from ComfyUI.');
    }
    if (!openComposer && $('provider').value !== 'local') return;
    $('provider').value = 'local';
    $('comfy-template').value = preset.id;
    $('comfy-size').value = preset.size;
    const [width, height] = comfySizes[preset.size];
    loadWorkflow({
      1: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: comfyCheckpoint } },
      2: { class_type: 'CLIPTextEncode', inputs: { clip: ['1', 1], text: preset.prompt }, _meta: { title: 'Image prompt' } },
      3: { class_type: 'CLIPTextEncode', inputs: { clip: ['1', 1], text: 'letters, watermark, people, blur' }, _meta: { title: 'Negative prompt' } },
      4: { class_type: 'EmptyLatentImage', inputs: { width, height, batch_size: 1 } },
      5: { class_type: 'KSampler', inputs: { seed: crypto.getRandomValues(new Uint32Array(1))[0], steps: 18, cfg: 7, sampler_name: 'euler', scheduler: 'normal', denoise: 1, model: ['1', 0], positive: ['2', 0], negative: ['3', 0], latent_image: ['4', 0] } },
      6: { class_type: 'VAEDecode', inputs: { samples: ['5', 0], vae: ['1', 2] } },
      7: { class_type: 'SaveImage', inputs: { images: ['6', 0], filename_prefix: 'VicoStudio' } },
    }, preset.name + ' · SD 1.5', true);
    $('workflow').value = '';
    $('prompt-node').value = '2';
    $('comfy-workflow').open = false;
    if (!$('prompt').value.trim() || $('prompt').value === quickComfyDefault) $('prompt').value = preset.prompt;
    quickComfyDefault = preset.prompt;
    providerChanged();
    page('create');
    $('prompt').focus();
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
  }
}

$('load-sample').addEventListener('click', event => {
  loadQuickComfy(comfyPresets.find(preset => preset.id === $('comfy-template').value), event.currentTarget);
});
$('comfy-presets').addEventListener('click', event => {
  const button = event.target.closest('[data-comfy-preset]');
  if (button) loadQuickComfy(comfyPresets.find(preset => preset.id === button.dataset.comfyPreset), button, true);
});
$('comfy-size').addEventListener('change', () => {
  if (!quickComfy) return;
  const [width, height] = comfySizes[$('comfy-size').value];
  Object.assign(workflow['4'].inputs, { width, height });
});
$('estimate').addEventListener('click', async () => {
  const button = $('estimate');
  button.disabled = true;
  button.textContent = 'Checking…';
  resetEstimate();
  try {
    if ($('prompt').required && !$('prompt').value.trim()) throw new Error('Enter a prompt first.');
    const body = generationBody();
    const result = await api('/api/estimate', body);
    if (JSON.stringify(body) !== JSON.stringify(generationBody())) {
      toast('Settings changed. Check the estimate again.');
      return;
    }
    liveEstimate = { body: JSON.stringify(body), quote: result.quote };
    $('estimate-value').textContent = money(result.usd);
    $('estimate-note').textContent = result.basis === 'published' ? 'Estimate from published rates' : 'Live estimate · ' + date(result.checked);
    expiryTimer = setTimeout(resetEstimate, result.quote ? Math.max(0, result.quote.expires * 1000 - Date.now()) : 600000);
    updateReady();
  } catch (error) {
    $('estimate-note').textContent = 'Estimate unavailable for these settings. Try another configuration or model.';
    toast(error.message);
  } finally {
    button.disabled = false;
    button.textContent = 'Check estimate ↗';
  }
});
$('generate-form').addEventListener('submit', event => {
  event.preventDefault();
  if (submitting || $('generate').disabled) return;
  let body;
  try { body = generationBody(); }
  catch (error) { toast(error.message); return; }
  const estimate = liveEstimate;
  if (body.provider === 'higgsfield' && estimate?.body !== JSON.stringify(body)) {
    resetEstimate();
    toast('Check the estimate again.');
    return;
  }
  const confirmation = {
    local: quickComfy ? 'Generate one image on your local GPU.' : 'Queue the workflow on this computer. Any cloud nodes use their configured services.',
    runpod: 'Queue the imported workflow on your Runpod ComfyUI server. Your running pod continues to incur its normal charges.',
    runpod_serverless: `Submit one FLUX.1 Schnell image to Runpod Serverless. Estimated cost ${$('estimate-value').textContent}.`,
    higgsfield: `Submit one ${body.model_label || boot.models.find(model => model.id === body.model)?.name || 'generation'} request to Higgsfield. Estimated cost ${$('estimate-value').textContent}.`,
  };
  $('confirm-copy').textContent = confirmation[body.provider];
  const dialog = $('confirm-dialog');
  dialog.returnValue = 'cancel';
  dialog.showModal();
  dialog.addEventListener('close', async () => {
    if (dialog.returnValue !== 'start') return;
    if (body.provider === 'higgsfield' && liveEstimate !== estimate) {
      toast('Check the estimate again.');
      return;
    }
    submitting = true;
    updateReady();
    $('generate').querySelector('span').textContent = 'Submitting…';
    try {
      const job = await api('/api/generate', { ...body, confirmed: true, quote: estimate?.quote });
      if (body.provider === 'higgsfield') resetEstimate();
      jobs.unshift(job);
      renderJobs();
      page('jobs');
      toast(job.status === 'submission_unknown'
        ? 'Submission status is uncertain. Check provider history before retrying.'
        : 'Check Generations for status and Library for completed outputs.');
    } catch (error) {
      toast(error.message);
    } finally {
      submitting = false;
      $('generate').querySelector('span').textContent = 'Generate';
      updateReady();
    }
  }, { once: true });
});
$('connections-form').addEventListener('submit',async event=>{event.preventDefault();$('save-connections').disabled=true;const body={};for(const id of ['local-url','remote-url','hush-url','hf-auth','hf-key','hunch-key','runpod-key','remote-key'])body[id.replaceAll('-','_')]=$(id).value;const balance=$('hf-balance').value;if(balance!==(boot.config.hf_balance==null?'':String(boot.config.hf_balance)))body.hf_balance=balance;for(const id of ['hf-key','hunch-key','runpod-key','remote-key'])body['clear_'+id.replaceAll('-','_')]=$('clear-'+id).checked;try{boot.config=await api('/api/connections',body);populateConnections();renderProviders();loadCatalog();$('save-state').textContent='Saved on this computer · '+date(new Date().toISOString());toast('Connections saved.');refresh();}catch(e){toast(e.message);}finally{$('save-connections').disabled=false;}});
function openSetting(key){const url=boot.config[key];if(!url)return toast('Add and save this connection first.');window.open(safeURL(url),'_blank','noopener,noreferrer');}
$('open-local').addEventListener('click',()=>openSetting('local_url'));$('open-hush').addEventListener('click',()=>openSetting('hush_url'));
async function showComfyModels(button, output) {
  button.disabled = true;
  output.textContent = 'Reading installed models…';
  try {
    const models = await api('/api/models?provider=local');
    output.innerHTML = models.length ? models.map(model => `<p>${esc(model.name)} <small>· ${esc(model.folder)}</small></p>`).join('')
      : 'ComfyUI reports no installed checkpoints, diffusion models, or LoRAs.';
  } catch (error) {
    output.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

function openComfyImport(provider) {
  $('provider').value = provider;
  providerChanged();
  page('create');
  $('comfy-workflow').open = true;
  $('workflow').focus();
}

for (const id of ['comfy-editor', 'comfy-credit-editor']) {
  $(id).addEventListener('click', () => openSetting('local_url'));
}
$('comfy-pod-editor').addEventListener('click', () => openSetting('remote_url'));
$('create-comfy-editor').addEventListener('click', () => openSetting($('provider').value === 'runpod' ? 'remote_url' : 'local_url'));
$('comfy-import').addEventListener('click', () => openComfyImport('local'));
$('comfy-pod-import').addEventListener('click', () => openComfyImport('runpod'));
$('load-models').addEventListener('click', event => showComfyModels(event.currentTarget, $('installed-models')));
$('comfy-refresh-models').addEventListener('click', event => showComfyModels(event.currentTarget, $('comfy-models')));

async function init() {
  try {
    boot = await api('/api/bootstrap');
    jobs = boot.jobs;
    populateConnections();
    $('comfy-template').replaceChildren(...comfyPresets.map(preset => new Option(preset.name, preset.id)));
    $('comfy-presets').innerHTML = comfyPresets.map(preset => `<button type="button" class="secondary" data-comfy-preset="${preset.id}">${preset.name}<small>${comfySizes[preset.size].join(' × ')}</small></button>`).join('');
    loadStoryboard();
    populateModelPicker();
    renderJobs();
    providerChanged();
    page(location.hash.slice(1) || 'create');
    loadCatalog();
    refresh();
    setInterval(async () => {
      try { jobs = await api('/api/jobs'); renderJobs(); }
      catch { /* Preserve last known jobs on a transient failure. */ }
    }, 12000);
    setInterval(refresh, 60000);
  } catch (error) {
    $('sync-label').textContent = 'Server unavailable';
    toast(error.message);
    $('generate').disabled = true;
  }
}
function renderMarketingBrief() {
  const related = marketingBrief ? jobs.filter(job => job.campaign?.id === marketingBrief.id) : [];
  const counts = Object.keys(names).map(provider => {
    const count = related.filter(job => job.status === 'completed' && job.provider === provider).length;
    return count ? names[provider] + ': ' + count : '';
  }).filter(Boolean);
  $('marketing-brief-status').textContent = marketingBrief
    ? marketingBrief.title + ' | ' + related.length + ' generation(s)' + (counts.length ? ' | Completed: ' + counts.join(', ') : '')
    : 'Import an approved production brief from DistroNow.';
  $('clear-marketing-brief').hidden = !marketingBrief;
}

$('marketing-brief').addEventListener('change', async () => {
  const input = $('marketing-brief');
  const file = input.files[0];
  if (!file) return;
  try {
    if (file.size > 100000) throw new Error('Campaign brief must be smaller than 100 KB.');
    const brief = JSON.parse(await file.text());
    if (input.files[0] !== file) return;
    if (brief?.format !== 'distronow-production-v1' ||
        typeof brief.id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(brief.id) ||
        typeof brief.title !== 'string' || !brief.title.trim() || brief.title.length > 200 ||
        typeof brief.prompt !== 'string' || !brief.prompt.trim() || brief.prompt.length > 20000) {
      throw new Error('Choose a valid DistroNow production brief JSON file.');
    }
    marketingBrief = { id: brief.id, title: brief.title.trim() };
    $('prompt').value = brief.prompt;
    renderMarketingBrief();
    resetEstimate();
    updateReady();
  } catch (error) {
    if (input.files[0] !== file) return;
    input.value = '';
    toast(error instanceof SyntaxError ? 'This file is not valid JSON.' : error.message);
  }
});

$('clear-marketing-brief').addEventListener('click', () => {
  marketingBrief = null;
  $('marketing-brief').value = '';
  renderMarketingBrief();
  resetEstimate();
  updateReady();
});

init();
