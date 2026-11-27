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
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = value => value == null ? '—' : '$'+Number(value).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});
const date = value => value ? new Date(value).toLocaleString([], {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}) : 'Not yet synced';
const safeURL = url => {try {const p=new URL(url,location.origin); return p.origin===location.origin || p.protocol==='https:' || (p.protocol==='http:'&&['127.0.0.1','localhost'].includes(p.hostname)) ? p.href : '#';} catch{return '#';}};
let marketingBrief = null;
const active = j => ['submitting','queued','running','in_progress'].includes(j.status);
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,6500);}
async function api(path,body){const response=await fetch(path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json','X-Studio-Token':boot.token},body:body===undefined?undefined:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw new Error(data.error||'Request failed');return data;}
function page(name){if(!$('page-'+name))name='create';document.querySelectorAll('.page').forEach(p=>p.hidden=p.id!=='page-'+name);document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===name));$('page-label').textContent={create:'Create',jobs:'Generations',gallery:'Library',balances:'Balances & usage',connections:'Connections'}[name];history.replaceState(null,'','#'+name);}
function badge(state,label){return `<span class="badge ${esc(state)}">${esc(label||state.replaceAll('_',' '))}</span>`;}
function renderProviders(){const cfg=boot.config;const local=health?.local;const rp=health?.runpod;const cloud=health?.remote;const hf=cfg.hunch_key_saved||cfg.hf_key_saved;const rows=[
 {id:'local',letter:'C',color:'mint',name:'ComfyUI Local',state:local?.state||'checking',label:local?.state==='online'?'Connected':local?.state==='offline'?'Offline':'Checking',value:local?.state==='online'?(local.gpu?.match(/RTX\s+\d+[^:]*/)?.[0]?.trim()||'GPU connected'):'Your computer',unit:local?.vram_total?`${(local.vram_total/2**30).toFixed(0)} GB`:'',sub:local?.state==='online'?`${local.running} running · ${local.pending} queued · ComfyUI ${local.version}`:'Start ComfyUI to connect'},
 {id:'higgsfield',letter:'H',color:'lavender',name:'Higgsfield',state:hf?'configured':'not_connected',label:cfg.hunch_key_saved?'Via HUNCH':hf?'Key saved':'Not connected',value:money(cfg.hf_balance),unit:cfg.hf_balance==null?'Balance not recorded':'Recorded balance',sub:cfg.hf_balance==null?'Image & video models via API':`Manual · updated ${date(cfg.hf_balance_at)}`},
 {id:'runpod_serverless',letter:'S',color:'peach',name:'Runpod Serverless',state:cfg.runpod_key_saved?'configured':'not_connected',label:cfg.runpod_key_saved?'Key saved':'Not connected',value:'FLUX.1 Schnell',unit:'',sub:'Text to image · pay per generation'},
 {id:'runpod',letter:'R',color:'peach',name:'Runpod Pod',state:cloud?.state==='online'?'connected':rp?.state||'not_connected',label:cloud?.state==='online'?'Pod online':rp?.state==='connected'?'Account connected':'Not connected',value:money(rp?.balance),unit:rp?.balance==null?'Account balance unavailable':'Account balance',sub:rp?.state==='connected'?`${money(rp.hourly)} / hour · ComfyUI ${cloud?.state==='online'?'online':'not connected'}`:'Cloud GPU · bring a ComfyUI pod'}];
 $('provider-cards').innerHTML=Object.keys(engineGuides).map(id=>rows.find(row=>row.id===id)).map(r=>`<button type="button" class="provider-card ${$('provider').value===r.id?'selected':''}" aria-pressed="${$('provider').value===r.id}" data-provider="${r.id}"><div class="provider-top"><span class="engine-icon ${r.color}" aria-hidden="true">${r.letter}</span><strong>${r.name}</strong>${badge(r.state,r.label)}</div><div class="provider-value">${esc(r.value)} <small>${esc(r.unit)}</small></div><div class="provider-sub">${esc(r.sub)}</div></button>`).join('');
 $('balance-cards').innerHTML=rows.filter(r=>r.id!=='runpod_serverless').map(r=>`<div class="provider-card"><div class="provider-top"><span class="engine-icon ${r.color}">${r.letter}</span><strong>${r.id==='runpod'?'Runpod account':r.name}</strong></div><div class="provider-value">${r.id==='local'?'Local compute':esc(r.value)}</div><p class="provider-sub">${r.id==='local'?'No prepaid balance. Electricity costs not tracked.':esc(r.sub)}</p>${r.id==='higgsfield'?'<a class="text-button" href="https://open.higgsfield.ai/billing" target="_blank" rel="noopener noreferrer">Open billing ↗</a>':''}</div>`).join('');
 const pods=rp?.pods||[];$('pods').innerHTML=pods.length?pods.map(p=>`<div class="pod"><div>${esc(p.name||p.id)}<small>${esc(p.id)}</small></div><div>${badge(p.desiredStatus.toLowerCase(),p.desiredStatus)}</div><div>${money(p.costPerHr)} / hr</div></div>`).join(''):`<div class="empty-mini"><span>◈</span><div>${rp?.state==='connected'?'No pods on this account':'Connect Runpod to see your instances'}<p>${esc(rp?.message||'Provisioning and pod controls are available in the Runpod console.')}</p></div></div>`;
 updateReady();
}
function renderModelFields(){const m=boot.models.find(m=>m.id===$('model').value);$('model-desc').textContent=m.description;$('ratio').innerHTML=m.ratios.map(r=>`<option>${r}</option>`).join('');$('resolution').innerHTML=m.resolutions.map(r=>`<option>${r}</option>`).join('');$('duration-field').hidden=m.kind!=='video';$('duration').innerHTML=(m.durations||[]).map(d=>`<option value="${d}">${d} seconds</option>`).join('');resetEstimate();}
function resetEstimate() {
  const costs = {local:['Local compute','Power costs not tracked'],runpod:['Pod hourly billing','Your running pod continues to bill'],runpod_serverless:['Pay per generation','See Runpod for model pricing'],higgsfield:['Not estimated yet','Check the price for your exact settings']};
  [$('estimate-value').textContent,$('estimate-note').textContent] = costs[$('provider').value];
}
function providerChanged() {
  const provider = $('provider').value;
  const comfy = usesComfy(provider);
  $('hf-fields').hidden = provider !== 'higgsfield';
  $('serverless-fields').hidden = provider !== 'runpod_serverless';
  $('comfy-fields').hidden = !comfy;
  $('estimate').hidden = provider !== 'higgsfield';
  $('prompt-help').textContent = !comfy ? 'Required' : $('prompt-node').value ? 'Replaces only the selected text node' : 'Optional note; workflow inputs stay unchanged';
  $('prompt').required = !comfy;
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
  $('load-sample').hidden = provider !== 'local';
  $('engine-guide-connect').hidden = provider === 'local';
}
function updateReady() {
  if (!boot) return;
  const provider = $('provider').value;
  let reason = '';
  if (provider === 'higgsfield' && !boot.config.hf_key_saved && !boot.config.hunch_key_saved) reason = 'Connect HUNCH or add a Higgsfield API key.';
  if (provider === 'runpod_serverless' && !boot.config.runpod_key_saved) reason = 'Add a Runpod API key with generation access in Connections.';
  if (provider === 'runpod_serverless' && !boot.runpod_serverless) reason = 'Restart Vico Studio to enable Runpod Serverless.';
  if (usesComfy(provider) && !workflow) reason = 'Import an API-format workflow to get started.';
  if (usesComfy(provider) && workflow && marketingBrief && !$('prompt-node').value) reason = 'Choose the text node for the campaign prompt.';
  if (provider === 'runpod' && !boot.config.remote_url) reason = 'Add a running pod’s ComfyUI URL in Connections.';
  if (provider === 'local' && health?.local.state === 'offline') reason = 'Your local ComfyUI is offline. Start it, then refresh.';
  if (provider === 'runpod' && boot.config.remote_url && health?.remote.state === 'offline') reason = 'The pod’s ComfyUI endpoint is offline. Check Connections.';
  $('generate').disabled = Boolean(reason) || submitting;
  const ready = {local:'Queues this workflow on your local ComfyUI server.',runpod:'Queues the workflow on your connected pod. Pod billing continues while it runs.',runpod_serverless:'Submits one billable Runpod Serverless image request.',higgsfield:'A paid request is submitted when you start generation.'};
  $('generate-note').textContent = reason || ready[provider];
}
function renderJobs(){const filter=$('job-filter').value;const shown=jobs.filter(j=>filter==='all'||filter==='active'&&active(j)||filter==='completed'&&j.status==='completed'||filter==='failed'&&!active(j)&&j.status!=='completed');$('job-count').textContent=jobs.length;
 $('jobs-list').innerHTML=shown.length?shown.map(j=>`<article class="job"><div><h3>${esc(j.model)}</h3><small>${esc(names[j.provider])} · ${date(j.created)}</small>${j.campaign ? '<p>Campaign: ' + esc(j.campaign.title) + '</p>' : ''}<p>${esc(j.prompt||'Imported workflow')}</p>${j.error?`<p class="error">${esc(j.error)}</p>`:''}${j.poll_error?`<p class="error">Status check: ${esc(j.poll_error)}</p>`:''}<div class="job-actions">${j.outputs.map((o,i)=>`<a href="${esc(safeURL(o.url))}" target="_blank" rel="noopener noreferrer">Open output ${i+1} ↗</a>`).join('')}<button class="text-button" data-reuse="${j.id}">Reuse prompt</button></div>${j.provider_cost_usd != null ? `<p>Provider-reported cost: ${money(j.provider_cost_usd)}</p>` : ''}<small>Job ${esc(j.request_id||j.id)}</small></div>${badge(j.status)}</article>`).join(''):`<div class="empty"><h2>${jobs.length?'No matching generations':'Your first idea starts here.'}</h2><p>${jobs.length?'Choose another status filter.':'Generations you start in this dashboard will appear here.'}</p><button class="secondary" data-go="create">Create something ↗</button></div>`;
 renderMarketingBrief();
 const last=jobs[0];$('latest-activity').innerHTML=last?`<div class="empty-mini"><span>✧</span><div>${esc(last.model)}<p>${esc(names[last.provider])} · ${date(last.created)}</p></div>${badge(last.status)}</div>`:'<div class="empty-mini"><span>✧</span><div>A fresh canvas<p>Your generations will appear here.</p></div></div>';
 const assets=jobs.filter(j=>j.status==='completed').flatMap(j=>j.outputs.map(o=>({j,o})));$('gallery').innerHTML=assets.length?assets.map(({j,o})=>{const url=esc(safeURL(o.url));return `<article class="asset">${o.kind==='video'?`<video src="${url}" controls preload="metadata"></video>`:o.kind==='audio'?`<audio src="${url}" controls preload="metadata"></audio>`:`<img src="${url}" alt="${esc(j.prompt||j.model)}" loading="lazy">`}<div class="asset-info"><h3>${esc(j.model)}</h3><small>${date(j.created)} · ${esc(names[j.provider])}</small>${j.expires_at?`<small>Provider link expires ${date(j.expires_at)}</small>`:''}<a href="${url}" target="_blank" rel="noopener noreferrer">Open / save original ↗</a></div></article>`;}).join(''):'<div class="empty"><h2>A home for what you make.</h2><p>Your completed images and videos will appear here.</p><button class="secondary" data-go="create">Start creating ↗</button></div>';
}
function populateConnections(){const c=boot.config;for(const [id,key] of [['local-url','local_url'],['remote-url','remote_url'],['hush-url','hush_url'],['hf-auth','hf_auth'],['hf-balance','hf_balance']])$(id).value=c[key]??'';for(const id of ['hf-key','hunch-key','runpod-key','remote-key']){$(id).value='';$(id+'-state').textContent=c[id.replaceAll('-','_')+'_saved']?'Saved / environment':'';$('clear-'+id).checked=false;}}
async function refresh(){if(refreshing)return;refreshing=true;$('refresh').disabled=true;$('sync-label').textContent='Syncing providers…';try{health=await api('/api/status');renderProviders();$('sync-label').textContent='Updated '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});}catch(e){$('sync-label').textContent='Connection check failed';toast(e.message);}finally{refreshing=false;$('refresh').disabled=false;}}
function generationBody(){const p=$('provider').value;return {provider:p,prompt:$('prompt').value,model:$('model').value,ratio:$('ratio').value,resolution:$('resolution').value,duration:Number($('duration').value),serverless_ratio:$('serverless-ratio').value,workflow:usesComfy(p)?workflow:null,workflow_name:workflowName,prompt_node:$('prompt-node').value,campaign:marketingBrief};}
document.addEventListener('click',event=>{const nav=event.target.closest('[data-page],[data-go]');if(nav)page(nav.dataset.page||nav.dataset.go);const provider=event.target.closest('[data-provider]');if(provider){$('provider').value=provider.dataset.provider;providerChanged();}const reuse=event.target.closest('[data-reuse]');if(reuse){const job=jobs.find(j=>j.id===reuse.dataset.reuse);$('prompt').value=job.prompt;marketingBrief=job.campaign||null;$('marketing-brief').value='';renderMarketingBrief();resetEstimate();updateReady();page('create');toast('Prompt copied. Choose your provider and workflow before running.');}});
$('provider').addEventListener('change',providerChanged);$('model').addEventListener('change',renderModelFields);['prompt','ratio','resolution','duration'].forEach(id=>$(id).addEventListener('input',resetEstimate));$('job-filter').addEventListener('change',renderJobs);$('refresh').addEventListener('click',refresh);
$('prompt-node').addEventListener('change',()=>{$('prompt-help').textContent=$('prompt-node').value?'Replaces only the selected text node':'Optional note; workflow inputs stay unchanged';if($('prompt-node').value&&!marketingBrief)$('prompt').value=workflow[$('prompt-node').value].inputs.text;updateReady();});
function loadWorkflow(graph, name) {
  if (!graph || Array.isArray(graph) || graph.nodes || !Object.keys(graph).length || !Object.values(graph).every(node => node && typeof node.class_type === 'string' && node.inputs && typeof node.inputs === 'object')) {
    throw new Error('Choose the API-format workflow exported by ComfyUI.');
  }
  workflow = graph;
  workflowName = name;
  $('workflow-label').textContent = name;
  const textNodes = Object.entries(graph).filter(([, node]) => typeof node.inputs.text === 'string');
  $('prompt-node').replaceChildren(new Option('Keep original workflow prompts', ''), ...textNodes.map(([id, node]) => new Option(`${node._meta?.title || node.class_type} · node ${id}`, id)));
  $('prompt-node-field').hidden = !textNodes.length;
  $('prompt-help').textContent = 'Optional note; workflow inputs stay unchanged';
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
    $('workflow-label').textContent = 'Import a ComfyUI workflow';
    $('prompt-node-field').hidden = true;
    $('prompt-node').replaceChildren();
    updateReady();
    toast(error.message);
  }
});

$('load-sample').addEventListener('click', async () => {
  if (!boot) return;
  const button = $('load-sample');
  button.disabled = true;
  const checkpoint = 'v1-5-pruned-emaonly.safetensors';
  try {
    const models = await api('/api/models?provider=local');
    if (!models.some(model => model.folder === 'checkpoints' && model.name === checkpoint)) {
      throw new Error('This sample needs the Stable Diffusion 1.5 checkpoint in local ComfyUI. You can also import your own workflow.');
    }
    if ($('provider').value !== 'local') return;
    const prompt = 'Studio product photograph of a dark green notebook on a rain-speckled slate desk, soft window light, simple composition, no text';
    loadWorkflow({
      1: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: checkpoint } },
      2: { class_type: 'CLIPTextEncode', inputs: { clip: ['1', 1], text: prompt }, _meta: { title: 'Image prompt' } },
      3: { class_type: 'CLIPTextEncode', inputs: { clip: ['1', 1], text: 'letters, watermark, people, blur' }, _meta: { title: 'Negative prompt' } },
      4: { class_type: 'EmptyLatentImage', inputs: { width: 512, height: 512, batch_size: 1 } },
      5: { class_type: 'KSampler', inputs: { seed: 22012, steps: 18, cfg: 7, sampler_name: 'euler', scheduler: 'normal', denoise: 1, model: ['1', 0], positive: ['2', 0], negative: ['3', 0], latent_image: ['4', 0] } },
      6: { class_type: 'VAEDecode', inputs: { samples: ['5', 0], vae: ['1', 2] } },
      7: { class_type: 'SaveImage', inputs: { images: ['6', 0], filename_prefix: 'VicoStudio_Sample' } },
    }, 'Sample product photo');
    $('workflow').value = '';
    $('prompt-node').value = '2';
    if (!$('prompt').value.trim()) $('prompt').value = prompt;
    providerChanged();
    toast('Sample loaded. Review the prompt, then choose Generate.');
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
  }
});
$('estimate').addEventListener('click',async()=>{const button=$('estimate');button.disabled=true;button.textContent='Checking…';const body=generationBody();try{const result=await api('/api/estimate',body);if(JSON.stringify(body)===JSON.stringify(generationBody())){$('estimate-value').textContent=money(result.usd);$('estimate-note').textContent='Live estimate · '+date(result.checked);}else toast('Settings changed. Check the estimate again.');}catch(e){toast(e.message);}finally{button.disabled=false;button.textContent='Check estimate ↗';}});
$('generate-form').addEventListener('submit', event => {
  event.preventDefault();
  if (submitting || $('generate').disabled) return;
  const body = generationBody();
  const confirmation = {
    local: 'Queue the imported workflow on this computer. It will use your local GPU.',
    runpod: 'Queue the imported workflow on your Runpod ComfyUI server. Your running pod continues to incur its normal charges.',
    runpod_serverless: 'Submit one FLUX.1 Schnell image to Runpod Serverless. Runpod charges your account for the request.',
    higgsfield: `Submit one ${boot.models.find(model => model.id === body.model)?.name ?? 'image or video'} request to Higgsfield. Cost: ${$('estimate-value').textContent}. Provider charges apply.`,
  };
  $('confirm-copy').textContent = confirmation[body.provider];
  const dialog = $('confirm-dialog');
  dialog.returnValue = 'cancel';
  dialog.showModal();
  dialog.addEventListener('close', async () => {
    if (dialog.returnValue !== 'start') return;
    submitting = true;
    updateReady();
    $('generate').querySelector('span').textContent = 'Submitting…';
    try {
      const job = await api('/api/generate', { ...body, confirmed: true });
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
$('connections-form').addEventListener('submit',async event=>{event.preventDefault();$('save-connections').disabled=true;const body={};for(const id of ['local-url','remote-url','hush-url','hf-auth','hf-key','hunch-key','runpod-key','remote-key'])body[id.replaceAll('-','_')]=$(id).value;const balance=$('hf-balance').value;if(balance!==(boot.config.hf_balance==null?'':String(boot.config.hf_balance)))body.hf_balance=balance;for(const id of ['hf-key','hunch-key','runpod-key','remote-key'])body['clear_'+id.replaceAll('-','_')]=$('clear-'+id).checked;try{boot.config=await api('/api/connections',body);populateConnections();renderProviders();$('save-state').textContent='Saved on this computer · '+date(new Date().toISOString());toast('Connections saved.');refresh();}catch(e){toast(e.message);}finally{$('save-connections').disabled=false;}});
function openSetting(key){const url=boot.config[key];if(!url)return toast('Add and save this connection first.');window.open(safeURL(url),'_blank','noopener,noreferrer');}
$('open-local').addEventListener('click',()=>openSetting('local_url'));$('open-hush').addEventListener('click',()=>openSetting('hush_url'));
$('load-models').addEventListener('click',async()=>{$('load-models').disabled=true;$('installed-models').textContent='Reading installed models…';try{const models=await api('/api/models?provider=local');$('installed-models').innerHTML=models.length?models.map(m=>`<p>${esc(m.name)} <small>· ${esc(m.folder)}</small></p>`).join(''):'No checkpoints, diffusion models or LoRAs are visible to the active server. Add models in ComfyUI or configure its model paths.';}catch(e){$('installed-models').textContent=e.message;}finally{$('load-models').disabled=false;}});
async function init(){try{boot=await api('/api/bootstrap');jobs=boot.jobs;$('model').innerHTML=boot.models.map(m=>`<option value="${m.id}">${m.name} · ${m.kind==='video'?'Video':'Image'}</option>`).join('');populateConnections();renderModelFields();renderJobs();providerChanged();page(location.hash.slice(1)||'create');refresh();setInterval(async()=>{try{jobs=await api('/api/jobs');renderJobs();}catch{/* Preserve last known jobs on a transient failure. */}},12000);setInterval(refresh,60000);}catch(e){$('sync-label').textContent='Server unavailable';toast(e.message);$('generate').disabled=true;}}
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
