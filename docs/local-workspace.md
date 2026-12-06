# Run DistroNow and Vico Studio Generation on Windows

Install Node.js with npm, Python 3.11 or later, the Supabase CLI, and a Docker-compatible runtime. Start the container runtime, then double-click `Start DistroNow Local.cmd`. The initial run downloads the locked Node dependencies and local Supabase containers. Open `http://127.0.0.1:3000/modules` after Next.js reports that it is ready.

- The launcher uses the project's existing Supabase migrations and loads the local API address and keys into the launch process. Local accounts and projects live in that local stack. Open the local Supabase mail testing inbox shown by `supabase status` for sign-in links.
- On the Projects page, choose **Create a brand workspace** to enter brand information manually. Website extraction is available through the original online flow.
- Vico Studio Generation runs on `http://127.0.0.1:8765` and appears under **Marketing OS → Media production** in each project. If Vico Studio Generation was already open separately, use **Open Vico Studio Generation in a new tab** from the same page.
- Vico Studio Generation reuses the neighboring `studio/data` directory when present. A standalone checkout stores its job history and settings under `%LOCALAPPDATA%\DistroNow\VicoStudio`. You can set `VICO_DATA_DIR` to use a specific existing data directory.
- Start ComfyUI separately. The image button in Brand & Audience Definition uses Vico Studio Generation and the local Stable Diffusion 1.5 checkpoint, then saves the PNG in local project storage. Vico Studio Generation also accepts API-format ComfyUI workflows for models installed on your machine. Configure Runpod or HUNCH in Vico Studio Generation for cloud generation.

For local text drafts, start a loopback chat-completions server such as LM Studio and load a chat model. Set `DISTRONOW_LOCAL_TEXT_URL` to its loopback origin, for example `http://127.0.0.1:1234`, and set `DISTRONOW_LOCAL_TEXT_MODEL` to the loaded model identifier. If the server requires a bearer token, set `DISTRONOW_LOCAL_TEXT_TOKEN`. Brand & Audience Definition uses the model for text assets, posts, hooks, audiences, and campaign calendars. Those tools use built-in templates if the local model is unavailable. Growth Suite drafts use the local model and report a setup error if it is unavailable.

You can also set `DISTRONOW_LOCAL_TEXT_CLI` to the absolute path of the LM Studio `lms` executable and set `DISTRONOW_LOCAL_TEXT_MODEL` to the loaded model identifier. Leave `DISTRONOW_LOCAL_TEXT_URL` empty to use the CLI with no separate HTTP listener.

Live web research, website extraction, lead discovery and enrichment, email delivery, publishing, and provider-backed video or voice generation require their respective online services. Projects created here use the local database. Hosted projects require a separate import.

## Run an AI marketing campaign

Open the project's **Growth Suite**. Each run uses the project's brand context and supports editing, approval, and export.

| Workflow | What to supply | What to review |
| --- | --- | --- |
| Buyer landing page | One audience, their immediate job, the offer, and proof | The order of buyer questions, the primary CTA, and the conversion event |
| Customer usability test | The live page, the main task, and any observed friction | Three test participants, neutral tasks, one proposed revision, and the before/after check |
| Hook and distribution experiment | The same offer, audience, asset, destination, and evidence for both hooks | The proof for each opening, the audience action and denominator, and the comparison window |
| Vico Studio Generation production brief | The product reference, format, visual constraints, and approved claim | One plain-text prompt. Approve it, export for Vico Studio Generation, and import it in Media production. |
| Creative review and repurposing | The resulting asset description, transcript, or performance notes | Product continuity, readable proof, rights and provenance, a human approval decision, and channel-specific edits |
| Search Console opportunity | Query and page rows, a date range, and relevant page copy | One intent mismatch, one evidence-backed improvement, and a comparable follow-up window |

The existing Performance analyst workflow can read supplied campaign results and suggest the next controlled test. The AI visibility workflow supports research and monitoring questions. Record AI-search observations with dates and source pages when you test them directly.

Course materials used are [Course 1](https://github.com/Vicorico17/connectea-course-hub/blob/main/year-4/course-1/outline.md), [Course 2](https://github.com/Vicorico17/connectea-course-hub/blob/main/year-4/references/course-2-instructor-guide.md), [Course 3](https://github.com/Vicorico17/connectea-course-hub/blob/main/public/year-4/course-3/index.html), and [Course 4](https://github.com/Vicorico17/connectea-course-hub/blob/main/public/year-4/course-4/teaching-guide.md).

For a hosted deployment, use the standard DistroNow environment and hosted database configuration. The Windows launcher enables the local model and embedded studio through process-level settings.
