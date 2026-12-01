# Facility Safety Inspection Platform Implementation Plan

Review draft · 2026-12-01 · [Requirements](requirements.md) · [Design](design.md)

Provide all three files to Claude Sonnet in Kiro. Use the baseline HTML and linked requirement IDs in each phase. Complete the acceptance checks before advancing. Keep the baseline HTML for comparison.

## 0. Establish the baseline and prepare the implementation

- [ ] Run the baseline 3D monitoring, training, quiz, field submission, corrective action, and register flows. Record the existing behavior.
- [ ] Read `tmp/template.html` and `p1_data.js` through `p5_field.js`. Identify the editable source and runtime entry point in the implementation project. Verify Three.js and script load and initialization order. Identify where site photos and generated training images are used.
- [ ] Review fields from the screenshots and pending scope decisions, including safe work permit forms and approval workflow and the standalone incident case menu. Confirm the quiz threshold, risk policy, photo handling scope, and AI provider.
- [ ] Select the runtime environment and storage approach. Determine whether existing browser records contain operational data and define any migration scope. Keep pending policy values configurable and obtain approval before production verification.

## 1. Access control and data foundation · COM-01, COM-02

- [ ] Implement administrator and field user roles and site-scoped permissions.
- [ ] Implement the data model and photo storage. Link analysis, reviews, corrective actions, and register entries through the submission ID.
- [ ] Review localStorage usage in `p1_data.js` and IndexedDB usage in `p5_field.js`. If migration is required, define record and field mappings and confirm that reruns avoid duplicate records.
- [ ] **Acceptance.** Field users cannot call administrator endpoints or access photos for unauthorized sites. Authorized submissions remain available after refreshing.

## 2. Field submissions and AI analysis · USR-04 to USR-07

- [ ] Reuse the existing bridge and tunnel surface picking and pins. Validate photo attachments and location. Remove assignee, plan, and due date inputs from the field submission form.
- [ ] Connect the `Viewer`, models, and pins in `p3_3d.js` to `readPhoto` and location picking in `p5_field.js`. Update `buildForm`, `UF`, `updAll`, and event handlers to remove dependencies on manual classification and corrective action inputs. Reset the form and open the user's submission detail from `submitField` after a successful save. Show an analysis-pending pin until classification is available.
- [ ] Implement submission persistence, the AI request, structured response validation, risk scoring, failure states, and retries. Label test responses and verify the production model integration separately.
- [ ] **Acceptance.** The model, element, coordinates, and photos are stored together. Administrators can see both successful and failed analysis. Duplicate submissions and analysis retries do not create duplicate records.

## 3. Administrator review, Stop Work, and corrective actions · ADM-04 to ADM-09

- [ ] Build an administrator review screen that records the original AI output, final assessment, and reason for corrections.
- [ ] Implement Stop Work for valid AI-derived risk scores of at least 6, including reason entry, confirmation, server validation, and status display.
- [ ] Support editing the assignee, plan, and due date and starting and completing actions in the administrator detail view. Connect before-and-after photos, history, status filters, and due date indicators.
- [ ] Use `renderActs` and `renderModal` in `p5_field.js` as integration points. Compare `riskCalc` and `GR` with the baseline example policy. Verify approved server-side risk and due date calculations separately from the 3D reinspection priority score.
- [ ] **Acceptance.** Stop Work is rejected at 5 and when the AI result is missing or invalid. An authorized administrator can confirm at 6 or above. Duplicate confirmations produce one record and the submitter can see the stoppage. Completion requires at least one post-action photo.

## 4. Administrator dashboard, Safety Records, and register · ADM-01 to ADM-03, ADM-10 to ADM-11, MAT-01 to MAT-09

- [ ] Connect defect counts per site and 3D bridge and tunnel pins to the administrator landing page.
- [ ] Apply site permissions to shared filters, result lists, details, attachments, and exports. Verify selection resets after a search or site change and direct attachment URLs cannot expose other sites. (MAT-01, MAT-09)
- [ ] Implement near-miss creation, editing, and filtered lookup. Verify that a record found by document number or date shows hazards, reduction measures, and attachments. (MAT-02)
- [ ] Link the safe work permit request and completion using one document ID. Confirm that approved forms can save both records and that their history can be retrieved. (MAT-03)
- [ ] Implement initial and ongoing assessment documents and item editing. Verify the initial management period and assessment fields, ongoing assessment round filters and baseline and residual grades, attachment categories, and comments from both reviewer groups. (MAT-04 to MAT-06)
- [ ] Implement additional hazard filters, instructions, corrective actions, recipient details, and AI review. Verify that the original AI output remains visible after review and that instruction and corrective action photos are distinguishable. (MAT-07, MAT-08)
- [ ] Rename the Client Defect Register ('발주처 결함표') to Risk Assessment Register ('위험성 평가표'). Align the browser, CSV, and print output.
- [ ] Connect the menu in `template.html` to `goTab`, `renderTwin`, `renderDetail`, and `renderReport` in `p4_ui.js`. Review `actCells` and `actCsv` in `p5_field.js` and verify that assessment values and due dates match between the UI and CSV.
- [ ] **Acceptance.** A new submission shows the same location, assessment, and action status in the 3D detail view and register. Each applicable record type supports creation and editing. Additional hazard AI output and administrator review history remain accessible.

## 5. Safety training and classification quiz · USR-01 to USR-03

- [ ] Add risk explanations, observation criteria, and response guidance to cards by defect type and level.
- [ ] Connect quiz results, incorrect-answer review, the passing threshold, and separate retake records.
- [ ] Use `CARDS` in `p1_data.js`, the training textures in `p2_paint.js`, and `Specimen` in `p3_3d.js` to extend `renderLearn` and the quiz in `p4_ui.js`. Verify that displayed results match the server's attempt results.
- [ ] **Acceptance.** A score just below the threshold fails and a score equal to it passes. A retake creates a new attempt and the earlier attempt remains available.

## 6. Integration verification and review

- [ ] Verify the full flow with sample data: photo and 3D location submission → AI analysis → administrator review → work stoppage and corrective action completion → register export.
- [ ] Verify role and site permissions, AI failure and retry behavior, persistence after refresh, and Korean CSV and print output. Exercise the 3D views and forms in the target desktop browsers.
- [ ] Use the checks in `check_refs.ps1` to review image and script paths. In the browser, check for missing assets and initialization errors and verify bridge and tunnel pin restoration and training and quiz specimen rendering.
- [ ] Confirm outstanding approvals and record pending policy decisions and verification results. At implementation handoff, report verification by requirement ID and list remaining issues for review.
