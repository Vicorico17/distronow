import copy
import json
import os
from pathlib import Path
import uuid
import threading
import unittest
from unittest.mock import patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError

TEST_DIR = Path(__file__).resolve().parent / ('test-data-' + uuid.uuid4().hex)
TEST_DIR.mkdir()
os.environ['VICO_DATA_DIR'] = str(TEST_DIR)
import server as s

class StudioTests(unittest.TestCase):
    def setUp(self):
        for filename in ('connections.json', 'studio.db'):
            (TEST_DIR / filename).unlink(missing_ok=True)
        self.graph = {'1': {'class_type': 'CLIPTextEncode', 'inputs': {'text': 'old'}}, '2': {'class_type': 'CLIPTextEncode', 'inputs': {'text': 'negative'}}}

    def test_encrypted_credentials_not_returned(self):
        if os.name != 'nt':
            self.skipTest('Windows credential storage')
        result = s.update_config({'hf_key': 'test-key-not-real'})
        self.assertTrue(result['hf_key_saved'])
        self.assertNotIn('test-key-not-real', json.dumps(result))
        self.assertNotIn('test-key-not-real', (s.DATA / 'connections.json').read_text())
        self.assertEqual(s.key('hf_key'), 'test-key-not-real')
        s.update_config({'clear_hf_key': True})
        self.assertFalse(s.public_config()['hf_key_saved'])

    def test_workflow_only_replaces_selected_node(self):
        original = copy.deepcopy(self.graph)
        result = s.prepare_workflow({'workflow': self.graph, 'prompt_node': '1', 'prompt': 'new'})
        self.assertEqual(result['1']['inputs']['text'], 'new')
        self.assertEqual(result['2']['inputs']['text'], 'negative')
        self.assertEqual(self.graph, original)
        with self.assertRaises(ValueError):
            s.prepare_workflow({'workflow': {'nodes': []}})

    def test_reject_invalid_urls_and_balance(self):
        for url in ('file:///etc/passwd', 'https://user:secret@example.com', 'https://example.com/?token=secret'):
            with self.assertRaises(ValueError):
                s.validate_url(url)
        with self.assertRaises(ValueError):
            s.validate_url('http://192.168.1.1', local=True)
        with self.assertRaises(ValueError):
            s.update_config({'hf_balance': 'nan'})

    def test_local_submit_and_completion(self):
        with patch.object(s, 'remote', return_value={'prompt_id': 'prompt-123'}):
            job = s.submit({'provider': 'local', 'workflow': self.graph, 'workflow_name': 'test.json'})
        self.assertEqual(job['status'], 'queued')
        history = {'prompt-123': {'status': {'status_str': 'success'}, 'outputs': {'5': {'images': [{'filename': 'output.png', 'type': 'output', 'subfolder': ''}]}}}}
        with patch.object(s, 'remote', return_value=history):
            finished = s.refresh_job(job)
        self.assertEqual(finished['status'], 'completed')
        public = s.public_job(finished)
        self.assertNotIn('base', public)
        self.assertTrue(public['outputs'][0]['url'].startswith('/api/media?'))
        self.assertEqual(len(s.all_jobs()), 1)

    def test_timeout_is_uncertain_and_never_retried(self):
        with patch.object(s, 'remote', side_effect=ValueError('timed out')) as request:
            job = s.submit({'provider': 'local', 'workflow': self.graph})
            s.refresh_job(job)
        self.assertEqual(request.call_count, 1)
        self.assertEqual(job['status'], 'submission_unknown')

    def test_imported_campaign_survives_to_generation_history(self):
        campaign = {'id': '00000000-0000-4000-8000-000000000001', 'title': 'Notebook ad'}
        body = {'provider': 'local', 'workflow': self.graph, 'campaign': campaign, 'prompt': 'Show the product in use.'}
        with patch.object(s, 'remote', return_value={'prompt_id': 'campaign-test'}) as request:
            with self.assertRaisesRegex(ValueError, 'Choose the ComfyUI text node'):
                s.submit(body)
            self.assertEqual(request.call_count, 0)
            job = s.submit(body | {'prompt_node': '1'})
        self.assertEqual(request.call_args.args[1]['prompt']['1']['inputs']['text'], body['prompt'])
        self.assertEqual(s.public_job(s.all_jobs()[0])['campaign'], campaign)
        self.assertEqual(job['status'], 'queued')

    def test_hf_estimate_and_video_payload(self):
        body = {'provider': 'higgsfield', 'model': 'kling4flash', 'prompt': 'A forest', 'duration': 10, 'resolution': '720p', 'ratio': '16:9'}
        with patch.object(s, 'hf_headers', return_value={'Authorization': 'Key test'}), patch.object(s, 'remote', return_value={'usd': '0.94'}) as call:
            self.assertEqual(s.estimate(body)['usd'], .94)
            self.assertIn('/estimate/kling-video/v4.0-flash/', call.call_args.args[0])
            self.assertEqual(call.call_args.args[1]['duration'], 10)
        with self.assertRaises(ValueError):
            s.hf_payload(body | {'duration': 1000})

    def test_hf_polling_outputs(self):
        job = {'id':'hf-test', 'created':s.now(), 'provider':'higgsfield', 'request_id':'123', 'status':'queued', 'outputs':[]}
        with patch.object(s, 'hf_headers', return_value={}), patch.object(s, 'remote', return_value={'status':'completed','video':{'url':'https://example.com/video.mp4'},'expires_at':'2026-11-12T00:00:00Z'}):
            result = s.refresh_job(job)
        self.assertEqual(result['outputs'][0]['kind'], 'video')
        self.assertEqual(result['status'], 'completed')

    def test_hunch_bridge_estimate_confirm_submit_and_poll(self):
        token = 'a' * 43
        body = {'provider': 'higgsfield', 'model': 'soul2', 'prompt': 'A forest', 'resolution': '720p', 'ratio': '1:1'}
        replies = [{'usd': .004}, {'request_id': 'signed-ref'}, {'status': 'completed', 'images': [{'url': 'https://example.com/image.png'}]}]
        with patch.dict(os.environ, {'HUNCH_VICO_BRIDGE_TOKEN': token}), patch.object(s, 'remote', side_effect=replies) as request:
            self.assertEqual(s.estimate(body)['usd'], .004)
            with self.assertRaisesRegex(ValueError, 'Confirm'):
                s.submit(body)
            job = s.submit(body | {'confirmed': True})
            self.assertEqual(job['hf_connection'], 'hunch')
            self.assertEqual(s.refresh_job(job)['status'], 'completed')
        self.assertEqual([c.args[0] for c in request.call_args_list], [s.HUNCH_HIGGSFIELD_ENDPOINT] * 3)
        self.assertEqual([c.args[1]['operation'] for c in request.call_args_list], ['estimate', 'submit', 'status'])
        self.assertEqual(request.call_args.args[1]['request_id'], 'signed-ref')
        self.assertEqual(request.call_args.args[2], {'Authorization': 'Bearer ' + token})

    def test_runpod_real_values_not_defaults(self):
        with patch.object(s, 'key', return_value='test'), patch.object(s, 'remote', return_value={'data':{'myself':{'clientBalance':12.5,'currentSpendPerHr':.42,'pods':[]}}}):
            result = s.runpod_status()
        self.assertEqual(result['balance'], 12.5)
        self.assertEqual(result['hourly'], .42)
        with patch.object(s, 'key', return_value=''):
            self.assertIsNone(s.runpod_status()['balance'])

    def test_runpod_serverless_submit_poll_and_publish_image(self):
        campaign = {'id': '00000000-0000-4000-8000-000000000001', 'title': 'Notebook ad'}
        body = {'provider': 'runpod_serverless', 'prompt': 'A green notebook', 'serverless_ratio': '9:16', 'campaign': campaign}
        replies = [{'id': 'job-123', 'status': 'IN_QUEUE'}, {'status': 'IN_PROGRESS'},
                   {'status': 'COMPLETED', 'output': {'image_url': 'https://image.runpod.ai/demo.png', 'cost': .003}}]
        with patch.object(s, 'key', return_value='test'), patch.object(s, 'remote', side_effect=replies) as request:
            job = s.submit(body)
            self.assertEqual(job['status'], 'queued')
            self.assertEqual(s.refresh_job(job)['status'], 'running')
            self.assertEqual(s.refresh_job(job)['status'], 'completed')
        self.assertEqual(request.call_args_list[0].args, (s.RUNPOD_IMAGE_ENDPOINT + '/run', {'input': {'prompt': 'A green notebook', 'width': 576, 'height': 1024}}, {'Authorization': 'Bearer test'}))
        self.assertEqual(request.call_args_list[-1].args, (s.RUNPOD_IMAGE_ENDPOINT + '/status/job-123',))
        public = s.public_job(s.all_jobs()[0])
        self.assertEqual(public['campaign'], campaign)
        self.assertEqual(public['provider_cost_usd'], .003)
        self.assertEqual(public['outputs'], [{'kind': 'image', 'url': 'https://image.runpod.ai/demo.png'}])

    def test_runpod_serverless_rejects_missing_key_and_invalid_ratio(self):
        body = {'provider': 'runpod_serverless', 'prompt': 'A green notebook'}
        with patch.object(s, 'key', return_value=''), patch.object(s, 'remote') as request:
            with self.assertRaisesRegex(ValueError, 'Save a Runpod API key'):
                s.submit(body)
            with self.assertRaisesRegex(ValueError, 'supported Runpod image aspect ratio'):
                s.submit(body | {'serverless_ratio': 'invalid'})
            request.assert_not_called()

    def test_runpod_serverless_uncertain_submission_is_never_retried(self):
        with patch.object(s, 'key', return_value='test'), patch.object(s, 'remote', side_effect=ValueError('timed out')) as request:
            job = s.submit({'provider': 'runpod_serverless', 'prompt': 'A green notebook'})
            s.refresh_job(job)
        self.assertEqual(job['status'], 'submission_unknown')
        self.assertEqual(request.call_count, 1)

    def test_http_protection_and_static_routes(self):
        httpd = s.ThreadingHTTPServer(('127.0.0.1', 0), s.Handler)
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        base = f'http://127.0.0.1:{httpd.server_port}'
        try:
            with urlopen(base + '/api/bootstrap') as r:
                info = json.load(r)
            self.assertEqual(info['token'], s.TOKEN)
            for path in ('/', '/app.js', '/style.css'):
                with urlopen(base + path) as r:
                    self.assertEqual(r.status, 200)
                    self.assertTrue(r.headers['Content-Security-Policy'])
            for headers in ({}, {'X-Studio-Token': s.TOKEN, 'Origin': 'https://evil.example'}):
                with self.assertRaises(HTTPError) as err:
                    urlopen(Request(base + '/api/connections', b'{}', headers=headers))
                self.assertEqual(err.exception.code, 403)
            with self.assertRaises(HTTPError) as err:
                urlopen(base + '/data/connections.json')
            self.assertEqual(err.exception.code, 404)
            req = Request(base + '/api/connections', json.dumps({'hf_balance': 12}).encode(), headers={'X-Studio-Token': s.TOKEN})
            with urlopen(req) as r:
                self.assertEqual(json.load(r)['hf_balance'], 12)
        finally:
            httpd.shutdown()
            httpd.server_close()

if __name__ == '__main__':
    unittest.main()
