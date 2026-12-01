# Facility Safety Inspection Platform Design

Review draft · 2026-12-01 · [Requirements](requirements.md)

## Baseline and planned changes

| Feature | Existing HTML | Implementation plan |
| --- | --- | --- |
| Administrator dashboard | 3D bridge and tunnel monitoring and defect details | Use monitoring as the administrator landing page. Render counts and pins from the same site data. |
| Training and quizzes | Five defect types at levels 1–5, a default ten-question quiz, and incorrect-answer review | Add risk and response guidance to cards. Store attempts and pass status on the server. |
| Field submissions | Photo upload, 3D surface picking, manual classification, and rule-based risk scoring | Reuse photo and location interaction. Connect classification and risk assessment to AI. Move corrective action inputs to the administrator view. |
| Corrective actions | Received, in progress, and completed states, due dates, risk distribution, before-and-after photos, and history | Edit assignees, plans, and due dates in administrator details. Store corrective action and work stoppage states independently. |
| Assessment register | Client Defect Register, CSV, and browser print | Use the Korean title '위험성 평가표' in the UI and output. Use the same assessment data across views and exports. |
| Storage | Browser-specific localStorage and IndexedDB | Store shared records on the server. Determine whether to migrate browser records after checking for operational data. |

## Source files and integration points

The baseline project is at `C:\Projects\2026-12-01_98jLKsmRk1rbLdFE`. The SHA-256 hashes of `tmp/index.html` and `artifacts/facility-safety-platform.html` match. The final HTML contains `three.min.js` and all five scripts from `p1_data.js` through `p5_field.js`. Maintain one editable source in the implementation project and generate the runtime HTML from it or load its scripts through that entry point.

| Source file | Reuse and changes |
| --- | --- |
| `tmp/template.html` | The HTML shell contains `/*THREE*/` and `/*APP*/` placeholders. Use the existing containers and styles as the basis for role-specific navigation and Safety Records. |
| `tmp/p1_data.js` | Use the five defect types and levels in `TYPES` and `CARDS` as the starting point for training and classification. Add approved criteria and response guidance. Evaluate migration separately for example data and browser records managed by `store`. |
| `tmp/p2_paint.js` | Reuse textures and thumbnails from `paint` and `thumbURL` for training and samples. Provide the actual photos attached to a submission as input to field AI analysis. |
| `tmp/p3_3d.js`, `tmp/three.min.js` | Reuse `Viewer`, `Specimen`, `buildBridge`, `buildTunnel`, and `makePin`. Verify orbit, zoom, surface picking, and pin restoration for bridges and tunnels against the existing Three.js behavior. |
| `tmp/p4_ui.js` | Adapt `goTab` for roles. Connect `renderTwin`, `renderDetail`, and `refreshPins` to server-backed data. Add response guidance to `renderLearn`. Connect the `startQuiz` and `showResult` workflow to server-side attempts. Update `renderReport` and its output. |
| `tmp/p5_field.js` | Reuse preview and picking behavior from `readPhoto`, `upV.onClick`, and `setPin`. Update `buildForm`, `UF`, `updAll`, input handlers, and `submitField` together to remove manual classification and corrective action inputs from field submissions and connect photo-based analysis. Connect administrator controls and state to `renderActs` and `renderModal`. |
| `tmp/qrcode.min.js` | The library content did not match an embedded script in the final HTML. QR functionality is outside the current scope and the library is excluded from implementation dependencies. |
| `tmp/check_refs.ps1` | Counts image and external asset references in the HTML and source files. Use the checks for static review and verify asset loading, 3D rendering, and navigation in a browser. |

The baseline scripts depend on browser globals and load order. For initial integration, check this sequence: Three.js → data → textures → 3D → UI → field workflow. Ensure that the display helpers in `p5_field.js` used by `p4_ui.js` are available before the first render. Use the IndexedDB `DB` and its in-memory fallback in `p5_field.js` to understand demo behavior. Update operational submission and corrective action state from server responses. In the field submission success path, replace `goTab('act')` with navigation to the submitter's own submission details.

## Screens and architecture

- Administrator navigation includes the defect dashboard, Safety Records, Field Submission Review, Corrective Actions, and the Risk Assessment Register. Safety Records contains Near Misses, Safe Work Permits, Initial Risk Assessments, Ongoing Risk Assessments, and Additional Hazards.
- Field user navigation includes Safety Training, Classification Quiz, and Field Submissions. Users attach photos, pick the 3D location, submit the report, and view analysis and work stoppage status on their own submission.
- Use a browser UI, an API for access control and business rules, a relational database, private photo storage, and an AI analysis worker. Select the runtime stack and AI provider after reviewing the implementation environment. Use Claude Sonnet in Kiro for implementation. Select the runtime model for field photo analysis separately.
- Store the 3D model ID and version, structural element ID, selected coordinates, and surface direction on the submission. Link submissions, reviews, corrective actions, and register entries using the same submission ID.

## Administrator safety records UI

Use the typography, colors, and card styles of the baseline facility platform. Show filters and the result count above the results list and selected record. Provide document content, attachments, and review history in the detail view. Clear document selection when filters or sites change.

| Record type | Screenshot reference | Design |
| --- | --- | --- |
| Near Misses | 152911 registration and 152931 lookup | Search the list and create or edit in the detail view. Link incident details, hazards, reduction measures, and attachments to the document. |
| Safe Work Permits | Request and completion menu entries in 152911 and 152931 | Link the request and work completion records to one permit. Confirm the forms before expanding detailed fields and approval states. |
| Initial Risk Assessments | 160722 initial or periodic assessment submission | Provide an assessment list, an item table for the selected assessment, attachments, and comments for the selected item from two reviewer groups. Store company and management period on the assessment and frequency, severity, and risk grade on each item. |
| Ongoing Risk Assessments | 160746 ongoing or ad hoc assessment submission | Group items under the assessment round and management period. Show baseline and residual grades together. Classify attachments as work schedules or attendee and signature records. |
| Additional Hazards | 160817 corrective actions and 160833 lookup | Provide views for instructions, corrective actions, recipients, and AI review. Distinguish instruction photos from corrective action photos. Link the AI output, administrator review, and action history by document ID. |

Use accident case screenshots 152950 and 153011 as references for list, details, attachments, and registration status. A dedicated incident case menu is pending a scope decision.

Common record fields include document ID, site, company, type, document number, author, and creation and update timestamps. Assessments can contain multiple items. Link comments to the item ID and author's role. Store item scores and grades with the applicable assessment policy version. Link attachments to the document and attachment category and record the file name, type, size, and storage reference. Apply the same site permissions to document reads and attachment downloads.

## Data and processing

| Data | Main fields |
| --- | --- |
| Field submission | ID, site, submitter, model, element, coordinates, location description, photo references, submission time, and analysis status |
| AI result and administrator review | Defect type and level, likelihood, severity, risk score, rationale and uncertainty, model and policy versions, and administrator's final values, reason, and timestamp |
| Corrective action and work stoppage | Submission ID, assignee, plan, due date, status, before-and-after photos, and completion record. Store stoppage status, reason, actor, and timestamp in a separate history. |
| Safety records and additional hazards | Site, record type, title, content, attachments, and change history. Link additional hazards to evidence, AI results, and review outcomes. |
| Training and quizzes | Cards by defect type and level, questions, passing threshold and score for each attempt, and attempt history |

1. Validate site access, photo format and size, and the selected location on the server. Link the saved submission to its analysis request. Use the same submission ID for duplicate requests and analysis retries. Enforce site- and user-scoped photo access.
2. The analysis worker consumes photos and location and element data. It returns structured results for defect type, level, likelihood, severity, and rationale. The server validates the approved criteria and response schema and calculates the score as likelihood × severity. The baseline uses a 1–5 scale on each axis. The scoring bands at 6, 12, and 20 and the corrective action due dates are examples pending approval. Keep the reinspection priority score separate from the risk score.
3. Preserve the original AI output. When an administrator confirms or corrects a result, record the final values, rationale, and history separately. Expose analysis failure or insufficient evidence on the submission and support review or reanalysis. Treat conclusions that cannot be supported by the provided evidence as insufficient evidence.
4. An authorized administrator can stop work when the field submission has a valid AI-derived risk score of 6 or more. Check role, site access, latest analysis score, and existing stoppage state in the UI and on the server. Require administrator confirmation and a reason. Duplicate requests must produce one stoppage record. Display stoppage independently of corrective action completion.
5. Suggest an action due date using the policy for the first confirmed risk assessment and record any corrections in the history. Use the same submission and action records for the register and 3D dashboard. Store the threshold for each quiz attempt and compare the unrounded percentage against it.

Approve required safety record fields, quiz thresholds, work resumption policy, and production AI criteria together with the pending decisions in the requirements.
