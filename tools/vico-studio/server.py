"""Vico Studio Generation: a loopback-only media dashboard. Python standard library only."""
import base64
import copy
import ctypes
import json
import math
import mimetypes
import os
from pathlib import Path
import re
import secrets
import sqlite3
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse, quote, urlencode, parse_qs
from urllib.request import Request, build_opener, HTTPRedirectHandler

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get('VICO_DATA_DIR', ROOT / 'data'))
DATA.mkdir(exist_ok=True, parents=True)
LOCK = threading.RLock()
TOKEN = secrets.token_urlsafe(32)
PARENT_ORIGIN = os.environ.get('VICO_PARENT_ORIGIN', '')
if not re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', PARENT_ORIGIN):
    PARENT_ORIGIN = ''
DEFAULTS = {'local_url': 'http://127.0.0.1:8188', 'remote_url': '', 'hush_url': '', 'hf_auth': 'Key', 'hf_balance': None, 'hf_balance_at': None}
RUNPOD_IMAGE_ENDPOINT = 'https://api.runpod.ai/v2/black-forest-labs-flux-1-schnell'
HUNCH_HIGGSFIELD_ENDPOINT = 'https://www.higgslaunch.com/api/integrations/vico/higgsfield'
SEEDANCE_ID = 'seedance25-direct'
# Standard text-to-video USD rates per output second from the model playground.
SEEDANCE_RATES = {'480p': 0.1177, '720p': 0.2647, '1080p': 0.6518}
RUNPOD_IMAGE_SIZES = {'1:1': (1024, 1024), '4:3': (1024, 768), '3:4': (768, 1024), '16:9': (1024, 576), '9:16': (576, 1024)}
RUNPOD_SCHNELL_USD_PER_MEGAPIXEL = 0.0024
RUNPOD_JOB_STATES = {'IN_QUEUE': 'queued', 'IN_PROGRESS': 'running', 'COMPLETED': 'completed', 'FAILED': 'failed', 'CANCELLED': 'canceled', 'CANCELED': 'canceled', 'TIMED_OUT': 'failed'}
COMFY_PROVIDERS = {'local', 'runpod'}
MODELS = [
    {'id': 'soul2', 'name': 'Soul 2', 'kind': 'image', 'path': 'higgsfield-ai/soul/v2/standard', 'description': 'Portraits, fashion & editorial images', 'resolutions': ['720p', '1080p'], 'ratios': ['4:3', '16:9', '9:16', '1:1'], 'defaults': {'batch_size': 1, 'enhance_prompt': True}},
    {'id': 'kling4flash', 'name': 'Kling 4.0 Flash', 'kind': 'video', 'path': 'kling-video/v4.0-flash/text-to-video', 'description': 'Fast text-to-video · 3, 10 or 20 seconds', 'resolutions': ['720p'], 'ratios': ['16:9', '9:16', '1:1', '21:9'], 'durations': [3, 10, 20], 'defaults': {}},
]
SEEDANCE = {
    'id': SEEDANCE_ID, 'name': 'Seedance 2.5 · Text to Video (Direct API)', 'kind': 'video',
    'path': 'bytedance/seedance-2.5/text-to-video', 'description': 'Text to Video · Direct Higgsfield API',
    'resolutions': ['720p', '480p', '1080p'], 'ratios': ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'],
    'durations': list(range(4, 31)), 'default_duration': 5, 'defaults': {},
    'docs': 'https://console.higgsfield.ai/models/bytedance/seedance-2.5/text-to-video/api-reference',
}
MODELS.append(SEEDANCE)

def now():
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())

@contextmanager
def connect_db():
    db = sqlite3.connect(DATA / 'studio.db', timeout=15)
    try:
        with db:
            db.execute('CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, body TEXT NOT NULL)')
            yield db
    finally:
        db.close()

def save_job(job):
    with connect_db() as db:
        db.execute('INSERT OR REPLACE INTO jobs VALUES (?,?)', (job['id'], json.dumps(job)))

def all_jobs():
    with connect_db() as db:
        return sorted([json.loads(r[0]) for r in db.execute('SELECT body FROM jobs')], key=lambda j: j['created'], reverse=True)

def load_config():
    with LOCK:
        p = DATA / 'connections.json'
        return DEFAULTS | (json.loads(p.read_text()) if p.exists() else {})

def protect(value, decrypt=False):
    if os.name != 'nt':
        raise ValueError('Saved credentials require Windows. Use environment variables on other systems.')
    class Blob(ctypes.Structure):
        _fields_ = [('size', ctypes.c_ulong), ('data', ctypes.POINTER(ctypes.c_char))]
    raw = base64.b64decode(value) if decrypt else value.encode()
    buf = ctypes.create_string_buffer(raw)
    source = Blob(len(raw), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char)))
    result = Blob()
    fn = ctypes.windll.crypt32.CryptUnprotectData if decrypt else ctypes.windll.crypt32.CryptProtectData
    if not fn(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(result)):
        raise ValueError('Windows credential encryption failed.')
    try:
        output = ctypes.string_at(result.data, result.size)
        return output.decode() if decrypt else base64.b64encode(output).decode()
    finally:
        ctypes.windll.kernel32.LocalFree(result.data)

def key(name, config=None):
    env = {'hf_key': 'HIGGSFIELD_API_KEY', 'hunch_key': 'HUNCH_VICO_BRIDGE_TOKEN', 'runpod_key': 'RUNPOD_API_KEY', 'remote_key': 'COMFY_REMOTE_API_KEY'}[name]
    cfg = config or load_config()
    return os.environ.get(env) or (protect(cfg[name], True) if cfg.get(name) else '')

def seedance_credential():
    credential = os.environ.get('HF_CREDENTIALS', '').strip()
    if not credential:
        # Only read the Higgsfield entry from the DistroNow local env file.
        try:
            with (ROOT.parents[1] / '.env.local').open(encoding='utf-8-sig') as settings:
                for line in settings:
                    name, _, value = line.partition('=')
                    if name.strip().removeprefix('export ') == 'HF_CREDENTIALS':
                        credential = value.strip().strip('"\'')
        except OSError:
            return ''
    return credential if re.fullmatch(r'[^:\s]+:[^:\s]+', credential) else ''

def seedance_headers():
    credential = seedance_credential()
    if not credential:
        raise ValueError('Set HF_CREDENTIALS in the DistroNow .env.local file.')
    return {'Authorization': 'Key ' + credential}

def validate_url(value, local=False):
    p = urlparse(value)
    if p.scheme not in ('http', 'https') or not p.hostname or p.username or p.password or p.query or p.fragment:
        raise ValueError('Use an HTTP(S) URL without credentials, query parameters or fragments.')
    if local and p.hostname not in ('localhost', '127.0.0.1', '::1'):
        raise ValueError('Local ComfyUI must use a loopback address.')
    if not local and p.scheme != 'https' and p.hostname not in ('localhost', '127.0.0.1', '::1'):
        raise ValueError('Remote services must use HTTPS.')
    return value.rstrip('/')

def update_config(body):
    with LOCK:
        cfg = load_config()
        for field in ('local_url', 'remote_url', 'hush_url'):
            if field in body:
                cfg[field] = validate_url(str(body[field]).strip(), field == 'local_url') if body[field] else (DEFAULTS[field])
        if 'hf_auth' in body:
            if body['hf_auth'] not in ('Key', 'Bearer'):
                raise ValueError('Invalid authentication scheme.')
            cfg['hf_auth'] = body['hf_auth']
        if 'hf_balance' in body:
            val = body['hf_balance']
            if val not in ('', None) and (not math.isfinite(float(val)) or float(val) < 0):
                raise ValueError('Balance must be a nonnegative number.')
            cfg['hf_balance'] = None if val in ('', None) else float(val)
            cfg['hf_balance_at'] = now()
        for field in ('hf_key', 'hunch_key', 'runpod_key', 'remote_key'):
            if body.get('clear_' + field):
                cfg.pop(field, None)
            elif body.get(field):
                credential = str(body[field]).strip()
                if '\r' in credential or '\n' in credential:
                    raise ValueError('Credential must be on one line.')
                if field == 'hunch_key' and not re.fullmatch(r'[A-Za-z0-9_-]{43}', credential):
                    raise ValueError('Enter a valid HUNCH bridge token.')
                cfg[field] = protect(credential)
        temp = DATA / 'connections.tmp'
        temp.write_text(json.dumps(cfg, indent=2))
        temp.replace(DATA / 'connections.json')
    return public_config()

def public_config():
    cfg = load_config()
    return ({k: cfg[k] for k in DEFAULTS}
            | {k + '_saved': bool(key(k, cfg)) for k in ('hf_key', 'hunch_key', 'runpod_key', 'remote_key')}
            | {'seedance_configured': bool(seedance_credential())})

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def remote(url, body=None, headers=None, timeout=12):
    req = Request(url, data=json.dumps(body).encode() if body is not None else None,
                  headers={'Accept': 'application/json', 'Content-Type': 'application/json', **(headers or {})})
    try:
        with build_opener(NoRedirect).open(req, timeout=timeout) as response:
            return json.loads(response.read(12_000_000))
    except HTTPError as exc:
        # Provider error bodies can echo private request data. Do not expose them.
        raise ValueError(f'Provider returned HTTP {exc.code}. Check credentials, model parameters and provider console.') from None
    except (URLError, TimeoutError, OSError):
        raise ValueError('Provider is unreachable or timed out. Check its address and connection.') from None

def comfy(provider, cfg=None):
    cfg = cfg or load_config()
    if provider not in COMFY_PROVIDERS:
        raise ValueError('Unknown ComfyUI provider.')
    url = cfg['local_url' if provider == 'local' else 'remote_url']
    if not url:
        raise ValueError('Add the Runpod ComfyUI URL in Connections.')
    headers = {}
    if provider == 'runpod' and key('remote_key', cfg):
        headers['Authorization'] = 'Bearer ' + key('remote_key', cfg)
    return url, headers

def hf_headers():
    cfg = load_config()
    credential = key('hf_key', cfg)
    if not credential:
        raise ValueError('Connect your Higgsfield API key first.')
    return {'Authorization': cfg['hf_auth'] + ' ' + credential}

def hunch_headers():
    token = key('hunch_key')
    if not token:
        raise ValueError('Save the HUNCH bridge token in Connections.')
    return {'Authorization': 'Bearer ' + token}

def hunch_catalog():
    return remote(HUNCH_HIGGSFIELD_ENDPOINT, {'operation': 'catalog'}, hunch_headers(), timeout=20)

def hunch_model_input(body):
    model = body.get('model')
    payload = body.get('hf_input')
    if not isinstance(model, str) or not re.fullmatch(r'[A-Za-z0-9./_-]{1,180}', model) or not isinstance(payload, dict):
        raise ValueError('Choose a Higgsfield model and complete its settings.')
    return {'model': model, 'input': payload}

def runpod_serverless_headers():
    credential = key('runpod_key')
    if not credential:
        raise ValueError('Save a Runpod API key with generation access in Connections.')
    return {'Authorization': 'Bearer ' + credential}

def runpod_image_payload(body):
    prompt = body.get('prompt')
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 20000:
        raise ValueError('Enter a prompt of up to 20,000 characters.')
    ratio = body.get('serverless_ratio', '1:1')
    if not isinstance(ratio, str) or ratio not in RUNPOD_IMAGE_SIZES:
        raise ValueError('Choose a supported Runpod image aspect ratio.')
    width, height = RUNPOD_IMAGE_SIZES[ratio]
    return {'input': {'prompt': prompt.strip(), 'width': width, 'height': height}}

def apply_runpod_result(job, result):
    state = result.get('status') if isinstance(result, dict) else None
    status = RUNPOD_JOB_STATES.get(state) if isinstance(state, str) else None
    if not status:
        raise ValueError('Runpod returned an unrecognized job status.')
    if status == 'completed':
        output = result.get('output')
        url = output.get('image_url') if isinstance(output, dict) else None
        parsed = urlparse(url) if isinstance(url, str) else None
        if not parsed or parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password:
            job.update(status='failed', error='Runpod completed the job without a usable image URL. Check the provider console.')
            return
        job['outputs'] = [{'kind': 'image', 'url': url}]
        cost = output.get('cost')
        if type(cost) in (int, float) and math.isfinite(cost) and cost >= 0:
            job['provider_cost_usd'] = cost
    elif status == 'failed':
        job['error'] = 'Runpod timed out.' if state == 'TIMED_OUT' else 'Runpod generation failed. Check the provider console.'
    job['status'] = status

def comfy_status(provider):
    try:
        url, headers = comfy(provider)
        stats = remote(url + '/system_stats', headers=headers, timeout=3)
        queue = remote(url + '/queue', headers=headers, timeout=3)
        device = next(iter(stats.get('devices', [])), {})
        return {'state': 'online', 'version': stats.get('system', {}).get('comfyui_version'),
                'gpu': device.get('name'), 'vram_total': device.get('vram_total'), 'vram_free': device.get('vram_free'),
                'running': len(queue.get('queue_running', [])), 'pending': len(queue.get('queue_pending', []))}
    except ValueError as exc:
        return {'state': 'offline', 'message': str(exc)}

def runpod_status():
    credential = key('runpod_key')
    if not credential:
        return {'state': 'not_connected', 'balance': None, 'hourly': None, 'pods': []}
    try:
        result = remote('https://api.runpod.io/graphql', {'query': 'query { myself { clientBalance currentSpendPerHr pods { id name desiredStatus costPerHr } } }'}, {'Authorization': 'Bearer ' + credential})
        if result.get('errors') or not result.get('data', {}).get('myself'):
            raise ValueError('Runpod account query failed. Check that the key has GraphQL read access.')
        me = result['data']['myself']
        return {'state': 'connected', 'balance': me.get('clientBalance'), 'hourly': me.get('currentSpendPerHr'), 'pods': me.get('pods', []), 'checked': now()}
    except ValueError as exc:
        return {'state': 'error', 'balance': None, 'hourly': None, 'pods': [], 'message': str(exc)}

def status():
    with ThreadPoolExecutor(max_workers=3) as pool:
        local = pool.submit(comfy_status, 'local')
        cloud = pool.submit(comfy_status, 'runpod')
        account = pool.submit(runpod_status)
        return {'local': local.result(), 'remote': cloud.result(), 'runpod': account.result(), 'checked': now()}

def hf_payload(body):
    model = next((m for m in MODELS if m['id'] == body.get('model')), None)
    if not model:
        raise ValueError('Select a supported model.')
    prompt = str(body.get('prompt', '')).strip()
    if not prompt or len(prompt) > 20000:
        raise ValueError('Enter a prompt of 1–20,000 characters.')
    resolution = body.get('resolution', model['resolutions'][0])
    ratio = body.get('ratio', model['ratios'][0])
    if resolution not in model['resolutions'] or ratio not in model['ratios']:
        raise ValueError('Unsupported resolution or aspect ratio.')
    payload = {**model['defaults'], 'prompt': prompt, 'resolution': resolution, 'aspect_ratio': ratio}
    if model['kind'] == 'video':
        duration = int(body.get('duration', model.get('default_duration', 10)))
        if duration not in model['durations']:
            raise ValueError('Unsupported duration.')
        payload['duration'] = duration
    return model, payload

def prepare_workflow(body):
    graph = copy.deepcopy(body.get('workflow'))
    if not isinstance(graph, dict) or not graph or 'nodes' in graph:
        raise ValueError('Import an API-format ComfyUI workflow, not the editor workflow JSON.')
    if not all(isinstance(n, dict) and isinstance(n.get('class_type'), str) and isinstance(n.get('inputs'), dict) for n in graph.values()):
        raise ValueError('Workflow nodes need class_type and inputs fields.')
    target = body.get('prompt_node')
    if target:
        if target not in graph or not isinstance(graph[target]['inputs'].get('text'), str):
            raise ValueError('Choose a text prompt node with a text input.')
        graph[target]['inputs']['text'] = str(body.get('prompt', ''))
    return graph

def estimate(body):
    if body.get('provider') != 'higgsfield':
        raise ValueError('Live estimates are available for Higgsfield.')
    if body.get('model') == SEEDANCE_ID:
        _, payload = hf_payload(body)
        return {'usd': round(SEEDANCE_RATES[payload['resolution']] * payload['duration'], 4),
                'checked': now(), 'basis': 'published'}
    if 'hf_input' in body:
        data = hunch_model_input(body)
        result = remote(HUNCH_HIGGSFIELD_ENDPOINT, {'operation': 'estimate', **data}, hunch_headers(), timeout=25)
    else:
        model, payload = hf_payload(body)
        if key('hunch_key'):
            request = {'operation': 'estimate', 'model': model['id'], 'input': payload}
            result = remote(HUNCH_HIGGSFIELD_ENDPOINT, request, hunch_headers(), timeout=25)
        else:
            result = remote('https://api.higgsfield.ai/estimate/' + model['path'], payload, hf_headers())
    usd = float(result['usd'])
    if not math.isfinite(usd) or usd < 0:
        raise ValueError('Provider returned an invalid estimate.')
    return {'usd': usd, 'checked': now()} | ({'quote': result['quote']} if isinstance(result.get('quote'), dict) else {})

def submit(body):
    provider = body.get('provider')
    if provider not in ('local', 'runpod', 'runpod_serverless', 'higgsfield'):
        raise ValueError('Choose a provider.')
    job = {'id': uuid.uuid4().hex, 'provider': provider, 'created': now(), 'status': 'submitting', 'outputs': [], 'prompt': str(body.get('prompt', ''))[:20000], 'model': body.get('model', 'ComfyUI workflow')}
    campaign = body.get('campaign')
    if campaign is not None:
        if not isinstance(campaign, dict):
            raise ValueError('Expected campaign details.')
        brief_id, title = campaign.get('id'), campaign.get('title')
        if not isinstance(brief_id, str) or not re.fullmatch(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}', brief_id, re.I):
            raise ValueError('Invalid DistroNow brief ID.')
        if not isinstance(title, str) or not title.strip() or len(title) > 200:
            raise ValueError('Invalid DistroNow brief title.')
        if provider in COMFY_PROVIDERS and not body.get('prompt_node'):
            raise ValueError('Choose the ComfyUI text node for the imported brief.')
        if not job['prompt'].strip() and 'hf_input' not in body:
            raise ValueError('Enter a campaign prompt.')
        job['campaign'] = {'id': brief_id, 'title': title.strip()}
    if provider == 'higgsfield':
        if body.get('model') == SEEDANCE_ID:
            if body.get('confirmed') is not True:
                raise ValueError('Confirm the paid Higgsfield generation first.')
            model, payload = hf_payload(body)
            headers = seedance_headers()
            url = 'https://api.higgsfield.ai/' + model['path']
            job.update(hf_connection='seedance_direct', model=model['name'],
                       estimate_usd=round(SEEDANCE_RATES[payload['resolution']] * payload['duration'], 4))
        elif 'hf_input' in body:
            data = hunch_model_input(body)
            price = body.get('quote')
            if body.get('confirmed') is not True or not isinstance(price, dict):
                raise ValueError('Check and confirm the live estimate before generating.')
            if type(price.get('expires')) is not int or price['expires'] <= time.time():
                raise ValueError('The live estimate expired. Check it again before generating.')
            headers = hunch_headers()
            url = HUNCH_HIGGSFIELD_ENDPOINT
            payload = {'operation': 'submit', **data, 'confirmed': True, 'quote': price}
            job.update(hf_connection='hunch', model=str(body.get('model_label') or data['model'])[:150],
                       estimate_usd=price.get('usd'))
        elif key('hunch_key'):
            model, payload = hf_payload(body)
            if body.get('confirmed') is not True:
                raise ValueError('Confirm the paid Higgsfield generation first.')
            headers = hunch_headers()
            url = HUNCH_HIGGSFIELD_ENDPOINT
            payload = {'operation': 'submit', 'model': model['id'], 'input': payload, 'confirmed': True}
            job.update(hf_connection='hunch', model=model['name'])
        else:
            model, payload = hf_payload(body)
            headers = hf_headers()
            url = 'https://api.higgsfield.ai/' + model['path']
            job['model'] = model['name']
    elif provider == 'runpod_serverless':
        payload = runpod_image_payload(body)
        headers = runpod_serverless_headers()
        url = RUNPOD_IMAGE_ENDPOINT + '/run'
        job['model'] = 'FLUX.1 Schnell'
        job['estimate_usd'] = payload['input']['width'] * payload['input']['height'] / 1_000_000 * RUNPOD_SCHNELL_USD_PER_MEGAPIXEL
    else:
        graph = prepare_workflow(body)
        base, headers = comfy(provider)
        job['base'] = base
        job['model'] = str(body.get('workflow_name', 'ComfyUI workflow'))[:150]
        url = base + '/prompt'
        payload = {'prompt': graph, 'client_id': 'vico-' + job['id']}
    # Persist first: a timeout after acceptance must never trigger an automatic retry.
    save_job(job)
    try:
        result = remote(url, payload, headers, timeout=60)
        id_field = {'higgsfield': 'request_id', 'runpod_serverless': 'id'}.get(provider, 'prompt_id')
        request_id = result.get(id_field) if isinstance(result, dict) else None
        if not request_id:
            raise ValueError('No job ID returned. Inspect the provider console before retrying.')
        job.update(request_id=str(request_id), status='queued')
        if provider == 'runpod_serverless' and result.get('status'):
            try:
                apply_runpod_result(job, result)
            except ValueError as exc:
                job['poll_error'] = str(exc)
    except ValueError as exc:
        job.update(status='submission_unknown', error=str(exc) + ' Check provider history before retrying.')
    save_job(job)
    return job

def refresh_job(job):
    if job['status'] not in ('queued', 'running', 'in_progress'):
        return job
    try:
        rid = quote(job['request_id'], safe='')
        if job['provider'] == 'higgsfield':
            if job.get('hf_connection') == 'hunch':
                result = remote(HUNCH_HIGGSFIELD_ENDPOINT, {'operation': 'status', 'request_id': job['request_id']}, hunch_headers(), timeout=25)
            elif job.get('hf_connection') == 'seedance_direct':
                result = remote('https://api.higgsfield.ai/requests/' + rid + '/status', headers=seedance_headers())
                status = result.get('status', job['status'])
                video = (result.get('video') or {}).get('url')
                job['status'] = {'nsfw': 'moderated', 'blocked': 'moderated', 'cancelled': 'canceled'}.get(status, status)
                job['outputs'] = []
                job['expires_at'] = result.get('expires_at')
                if job['status'] == 'completed':
                    if isinstance(video, str) and urlparse(video).scheme == 'https' and urlparse(video).hostname:
                        job['outputs'] = [{'kind': 'video', 'url': video}]
                    else:
                        job.update(status='failed', error='Higgsfield completed the request without a usable video URL.')
                save_job(job)
                return job
            else:
                result = remote('https://api.higgsfield.ai/requests/' + rid + '/status', headers=hf_headers())
            job['status'] = result.get('status', job['status'])
            job['outputs'] = [{'kind': 'image', 'url': x['url']} for x in result.get('images', []) if x.get('url')]
            for field in ('video', 'audio'):
                if (result.get(field) or {}).get('url'):
                    job['outputs'].append({'kind': field, 'url': result[field]['url']})
            job['expires_at'] = result.get('expires_at')
            if result.get('error'):
                job['error'] = str(result['error'])[:500]
        elif job['provider'] == 'runpod_serverless':
            result = remote(RUNPOD_IMAGE_ENDPOINT + '/status/' + rid, headers=runpod_serverless_headers())
            apply_runpod_result(job, result)
        else:
            current_base, headers = comfy(job['provider'])
            if current_base != job['base']:
                raise ValueError('Restore the original ComfyUI URL to refresh this job.')
            hist = remote(job['base'] + '/history/' + rid, headers=headers)
            if job['request_id'] in hist:
                item = hist[job['request_id']]
                job['status'] = 'failed' if item.get('status', {}).get('status_str') == 'error' else 'completed'
                job['outputs'] = []
                for node in item.get('outputs', {}).values():
                    for group in ('images', 'gifs', 'videos', 'audio'):
                        for output in node.get(group, []):
                            if not isinstance(output, dict) or not output.get('filename'):
                                continue
                            kind = 'video' if output['filename'].lower().endswith(('.mp4', '.webm', '.mov')) else ('audio' if group == 'audio' else 'image')
                            job['outputs'].append({'kind': kind, 'filename': output['filename'], 'query': {k: output[k] for k in ('filename', 'subfolder', 'type') if k in output}})
            else:
                queue = remote(job['base'] + '/queue', headers=headers)
                running = [x[1] for x in queue.get('queue_running', [])]
                pending = [x[1] for x in queue.get('queue_pending', [])]
                job['status'] = 'running' if job['request_id'] in running else ('queued' if job['request_id'] in pending else 'unknown')
        job.pop('poll_error', None)
    except (ValueError, KeyError, TypeError) as exc:
        job['poll_error'] = str(exc)
    save_job(job)
    return job

def poll_jobs():
    # Polling runs while the dashboard server is open, even with its browser tab closed.
    while True:
        try:
            for job in all_jobs():
                refresh_job(job)
        except Exception:
            pass
        time.sleep(12)

def public_job(job):
    j = copy.deepcopy(job)
    j.pop('base', None)
    for i, output in enumerate(j['outputs']):
        if 'query' in output:
            output['url'] = '/api/media?' + urlencode({'job': j['id'], 'index': i})
            output.pop('query')
    return j

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def send(self, value, status_code=200, content_type='application/json'):
        raw = json.dumps(value).encode() if content_type == 'application/json' else value
        self.send_response(status_code)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(raw)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        embedded = PARENT_ORIGIN and urlparse(self.path).path == '/' and content_type.startswith('text/html')
        if not embedded:
            self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Referrer-Policy', 'no-referrer')
        ancestors = PARENT_ORIGIN if embedded else "'none'"
        self.send_header('Content-Security-Policy', f"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: data:; media-src 'self' https:; connect-src 'self'; frame-ancestors {ancestors}; base-uri 'none'; form-action 'self'")
        self.end_headers()
        self.wfile.write(raw)

    def allowed(self, mutation=False):
        allowed = {f'127.0.0.1:{self.server.server_port}', f'localhost:{self.server.server_port}'}
        if self.headers.get('Host') not in allowed:
            return False
        if self.headers.get('Origin') and self.headers['Origin'] not in {'http://' + h for h in allowed}:
            return False
        if self.headers.get('Sec-Fetch-Site') == 'cross-site':
            return False
        return not mutation or secrets.compare_digest(self.headers.get('X-Studio-Token', ''), TOKEN)

    def do_GET(self):
        if not self.allowed():
            return self.send({'error': 'Local dashboard access only.'}, 403)
        path = urlparse(self.path).path
        try:
            if path == '/api/bootstrap':
                return self.send({'token': TOKEN, 'config': public_config(), 'models': MODELS, 'jobs': [public_job(j) for j in all_jobs()], 'runpod_serverless': True, 'catalog_checked': '2026-11-05',
                                  'runpod_image_pricing': {'sizes': RUNPOD_IMAGE_SIZES, 'usd_per_megapixel': RUNPOD_SCHNELL_USD_PER_MEGAPIXEL}})
            if path == '/api/higgsfield/catalog':
                return self.send(hunch_catalog())
            if path == '/api/status':
                return self.send(status())
            if path == '/api/jobs':
                return self.send([public_job(j) for j in all_jobs()])
            if path == '/api/models':
                provider = parse_qs(urlparse(self.path).query).get('provider', ['local'])[0]
                base, headers = comfy(provider)
                found = []
                for folder in ('checkpoints', 'diffusion_models', 'loras'):
                    found.extend({'name': n, 'folder': folder} for n in remote(base + '/models/' + folder, headers=headers))
                return self.send(found)
            if path == '/api/media':
                params = parse_qs(urlparse(self.path).query)
                job = next(j for j in all_jobs() if j['id'] == params['job'][0])
                out = job['outputs'][int(params['index'][0])]
                base, headers = comfy(job['provider'])
                if base != job['base']:
                    raise ValueError('Original ComfyUI endpoint is no longer connected.')
                req = Request(base + '/view?' + urlencode(out['query']), headers=headers)
                with build_opener(NoRedirect).open(req, timeout=60) as r:
                    return self.send(r.read(200_000_000), content_type=r.headers.get('Content-Type', 'application/octet-stream'))
            static = {'/': 'index.html', '/app.js': 'app.js', '/style.css': 'style.css',
                      '/preset-previews.png': 'preset-previews.png'}
            if path not in static:
                return self.send({'error': 'Not found'}, 404)
            file = ROOT / 'static' / static[path]
            return self.send(file.read_bytes(), content_type=mimetypes.guess_type(file)[0] or 'text/plain')
        except (ValueError, KeyError, TypeError, StopIteration, IndexError, OSError):
            return self.send({'error': 'Unable to read provider data. Check the connection and try again.'}, 502)

    def do_POST(self):
        if not self.allowed(True):
            return self.send({'error': 'Reload this dashboard before making changes.'}, 403)
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 5_000_000:
                raise ValueError('Request size must be between 1 byte and 5 MB.')
            body = json.loads(self.rfile.read(length))
            if not isinstance(body, dict):
                raise ValueError('Expected a JSON object.')
            if self.path == '/api/connections':
                return self.send(update_config(body))
            if self.path == '/api/estimate':
                return self.send(estimate(body))
            if self.path == '/api/generate':
                return self.send(public_job(submit(body)))
            return self.send({'error': 'Not found'}, 404)
        except (ValueError, KeyError, TypeError) as exc:
            return self.send({'error': str(exc)}, 400)
        except Exception:
            return self.send({'error': 'The operation failed. Check your connection and server configuration.'}, 500)

def main():
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8765)
    args = parser.parse_args()
    # Preserve interrupted submissions as uncertain; never resubmit automatically.
    for job in all_jobs():
        if job['status'] == 'submitting':
            job.update(status='submission_unknown', error='Server stopped during submission. Check provider history before retrying.')
            save_job(job)
    httpd = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    threading.Thread(target=poll_jobs, daemon=True).start()
    print(f'Vico Studio Generation ready at http://127.0.0.1:{args.port}', flush=True)
    httpd.serve_forever()

if __name__ == '__main__':
    main()
