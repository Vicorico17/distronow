VICO STUDIO GENERATION
======================
Use "Start DistroNow Local.cmd" from the DistroNow project root.
For standalone use, run python server.py and open http://127.0.0.1:8765.
Requires Python 3.11+. No packages or build step.

Available features
- Live local ComfyUI status, VRAM, queue and installed model inventory.
- Import API-format workflow JSON; optionally replace one selected text node.
- Submit workflows to local ComfyUI or an existing remote Runpod ComfyUI.
- Generate images with Runpod Serverless using FLUX.1 Schnell and your prompt.
- Higgsfield Soul 2 image and Kling 4.0 Flash video presets, live cost estimate,
  submission, polling and output links. Account access must be connected/tested.
- Runpod balance, current hourly spend and pods through GraphQL read access.
- Hush workspace shortcut; its API integration needs the actual service details.
- Persistent job history and gallery for jobs submitted through this dashboard.
- Import an approved DistroNow production brief JSON file, select a provider,
  and track generations associated with that brief.

Connections
Enter API keys in the dashboard, not in chat. Saved credentials are encrypted
with Windows DPAPI for the current Windows account. They are never returned
to the browser. Settings and jobs live in data/ (excluded by .gitignore).
Optional environment variables: HIGGSFIELD_API_KEY, RUNPOD_API_KEY,
COMFY_REMOTE_API_KEY. These take priority over saved credentials.
The server binds only to 127.0.0.1 and validates Host, Origin and mutation tokens.
It is a personal local tool, not a public or multi-user hosting server.

Higgsfield balance is MANUALLY recorded, with its update timestamp. No documented
balance API was found. Use the Billing link for the authoritative balance.
Provider docs conflict on Key vs Bearer auth; select the scheme for your account
and verify using Check estimate. Keys are not automatically retried with another
scheme. Preset endpoints were checked against provider docs on 2026-11-05.
Model availability and provider prices can change. Estimates are not invoices.

Importing ComfyUI workflows
Export using Save (API Format), not the normal editor JSON. Enable developer
options in ComfyUI if needed. Referenced models and input files must already
exist on the chosen server. Import preserves every input unless you explicitly
choose a text node to replace. The active local server currently reports no
checkpoints/diffusion models, despite files in another installation.

Limits
No pod is provisioned or started by this dashboard. Use the Runpod console link,
then add the running pod's HTTPS ComfyUI address. Its API key for billing is
separate from any optional bearer token protecting the ComfyUI endpoint.
For Serverless, save a Runpod API key with generation access and select Runpod
Serverless in Create. This uses the prebuilt FLUX.1 Schnell public endpoint and
bills per generation. Review provider pricing before submitting. Generated image
links expire, so download outputs you want to keep.
No paid generation is performed during setup. Cloud integration tests use mocks
until real credentials are connected. Imported workflow correctness is validated
by the target ComfyUI server on submission.
Cloud outputs are provider-hosted and may expire (Higgsfield normally seven days).
Use Open / save original in Library to save files before expiry. Local outputs
remain in ComfyUI's output folder. The gallery is not a backup of output files.
Submission timeouts are marked uncertain; check provider history before retrying.
No automatic resubmission, pod lifecycle control or job cancellation is provided.
Jobs poll every 12 seconds while the Python server is running.
To stop the dashboard, stop its specific python server.py process in Task Manager.

References
https://docs.comfy.org/development/comfyui-server/comms_routes
https://graphql-spec.runpod.io/
https://docs.runpod.io/public-endpoints/requests
https://open.higgsfield.ai/quick-start
https://open.higgsfield.ai/models/higgsfield-ai/soul/v2/standard/api-reference
https://open.higgsfield.ai/models/kling-video/v4.0-flash/text-to-video/api-reference
https://docs.higgsfield.ai/docs/concepts/billing-and-retention
