# Facility Safety Inspection Platform Requirements

Review draft · 2026-12-01

## Scope and references

Use `C:\Projects\2026-12-01_98jLKsmRk1rbLdFE\artifacts\facility-safety-platform.html` as the baseline for 3D bridge and tunnel monitoring, training cards, quizzes, field submissions, corrective actions, and reporting. The product is a Korean-language desktop web application for administrators and field users. The eight Smart Risk Assessment screenshots inform the administrator's safety records filters and fields.

`tmp/index.html` is identical to the baseline HTML. Refer to `p1_data.js` through `p5_field.js`, which are embedded in that HTML, to locate existing behavior and reusable code. The requirements below define the scope of AI analysis, administrator permissions, and safety records.

Use the same requirement IDs in the design and task plan. The EARS patterns use **When** for events, **While** for states, and **If ... then** for exceptions.

## Common requirements

| ID | EARS pattern | Requirement |
| --- | --- | --- |
| COM-01 | Ubiquitous | The system shall provide role-specific navigation for administrators and field users and verify the caller's role and access to the target site on the server for each request. |
| COM-02 | Unwanted behavior | If a request is unauthorized, then the system shall reject the read or write operation. |

## Administrator requirements

| ID | EARS pattern | Requirement |
| --- | --- | --- |
| ADM-01 | Event-driven | When an administrator opens the dashboard, the system shall show defect counts and corrective action status by site alongside 3D bridge or tunnel models with defect pins. When the administrator selects a pin, the system shall show the location, submitted photos, risk assessment, and corrective action status. |
| ADM-02 | Event-driven | When an administrator selects Near Misses, Safe Work Permits, Initial Risk Assessments, or Ongoing Risk Assessments in Safety Records, the system shall show the relevant list and details and allow records to be created and edited. |
| ADM-03 | Event-driven | When an administrator opens an AI result for an additional hazard, the system shall show the submitted evidence, AI output, and result status. When the administrator saves a review, the system shall retain the review outcome and rationale alongside the original AI output. |
| ADM-04 | Event-driven | When an administrator opens a field submission, the system shall show the photos, 3D location, AI defect classification, AI-derived risk score, and rationale. When the administrator confirms or corrects the classification or assessment, the system shall store the final values and any correction rationale separately from the original AI output. |
| ADM-05 | State-driven | While a field submission has a valid AI-derived risk score of at least 6 and no recorded work stoppage, the system shall enable the Stop Work button for an authorized administrator. |
| ADM-06 | Event-driven | When an authorized administrator enters a reason and confirms Stop Work, the system shall record the stoppage status, reason, actor, and timestamp and show the stoppage in both the administrator's and submitter's detail views. |
| ADM-07 | Unwanted behavior | If the AI-derived risk score is below 6, missing, or invalid, then the system shall prevent Stop Work through both the administrator UI and the server for this workflow. |
| ADM-08 | Event-driven | When an administrator saves an assignee, corrective action plan, or due date, or starts or completes an action, the system shall update the record and change history. When an administrator submits completion, the system shall require at least one post-action photo. |
| ADM-09 | Ubiquitous | The system shall support filtering corrective actions by received, in progress, completed, overdue, and risk grade. |
| ADM-10 | Ubiquitous | The system shall rename the existing Client Defect Register ('발주처 결함표') to Risk Assessment Register ('위험성 평가표') in the Korean UI and retain CSV export and browser printing or PDF saving. |
| ADM-11 | Event-driven | When an administrator opens or exports the Risk Assessment Register, the system shall show the location, defect, AI classification, final determination, risk assessment, corrective action status, and rationale for each applicable record. The system shall label values awaiting confirmation as pending. |

## Administrator safety records

| ID | EARS pattern | Requirement |
| --- | --- | --- |
| MAT-01 | Event-driven | When an administrator applies filters in Safety Records, the system shall show matching records and counts for authorized sites. When the administrator selects a site or document, the system shall show its corresponding list or details and attachments. |
| MAT-02 | Event-driven | When an administrator creates or views a near-miss record, the system shall support category, document number, title, incident site, work type, incident type, date written, hazards, risk reduction measures, and attachments. When the administrator searches, the system shall support filters for category, document number or title, incident site, work type, and date range. |
| MAT-03 | Event-driven | When an administrator opens Safe Work Permits, the system shall allow permit requests and work completion records to be viewed and registered under the same permit. Detailed forms and approval permissions are pending review. |
| MAT-04 | Event-driven | When an administrator opens Initial Risk Assessments, the system shall allow filtering by site and assessment category. When an administrator saves an assessment, the system shall support company, management period, and major work category on the document, and work type, location, hazards, incident type, frequency, severity, risk grade, and priority flag on each item. The system shall support attachments such as work schedules and worker participation records. |
| MAT-05 | Event-driven | When an administrator opens Ongoing Risk Assessments, the system shall allow filtering by site, assessment year and month, round, priority flag, and company. When the administrator edits an assessment, the system shall support work type, location, subject, hazards, incident type, risk grade, priority flag, reduction measures, residual risk grade, workforce size, mitigation assignee, verifier, and work dates. The system shall support work schedules, attendee records, and signature-sheet photos as attachments. |
| MAT-06 | Event-driven | When an administrator selects an initial or ongoing assessment item, the system shall support recording comments from site supervisors or team leads and from safety or health managers, with the author and timestamp for each comment. |
| MAT-07 | Event-driven | When an administrator searches Additional Hazards, the system shall support filters for action status, issuance status, instruction date range, site, company, document number, and author category. When the administrator opens a document, the system shall show instructions and their photos, corrective actions and their photos, recipients, and AI review results. |
| MAT-08 | Event-driven | When an administrator saves an AI review or corrective action for an additional hazard, the system shall preserve the review outcome and rationale alongside the original AI output and link action status, date, actor, details, and evidence photos to the same document. |
| MAT-09 | Event-driven | When an authorized administrator exports safety records or downloads an attachment, the system shall return only the selected content covered by the administrator's site permissions. |

## Field user requirements

| ID | EARS pattern | Requirement |
| --- | --- | --- |
| USR-01 | Event-driven | When a field user opens a training card, the system shall show a 3D specimen, risk explanation, observation and classification criteria, and response guidance for the selected defect type and level from 1 to 5. |
| USR-02 | Event-driven | When a field user submits a classification quiz, the system shall show the percentage correct, explanations for incorrect answers, and the result against the approved passing threshold. |
| USR-03 | Conditional | If the quiz score is below the passing threshold, then the system shall record a failed attempt and offer a retake. When the user retakes the quiz, the system shall store it as a separate attempt. |
| USR-04 | Event-driven | When a field user selects a point on a bridge or tunnel model, the system shall identify the structural element and show a pin at the selected point. When the user submits the report, the system shall store the location with the photos. |
| USR-05 | Event-driven | When a field user submits a report with at least one site photo and a 3D location, the system shall save the report and request AI defect classification and risk assessment. When the result is ready, the system shall link it to the report and make it available for administrator review. |
| USR-06 | Ubiquitous | The system shall provide the assignee, action plan, and due date inputs in the administrator's Corrective Actions view and omit those inputs from the field submission form. |
| USR-07 | Unwanted behavior | If AI analysis fails or the evidence is insufficient, then the system shall preserve the field submission and photos and display Analysis Failed or Additional Information Required. |

## Decisions pending review

- Confirm the quiz passing threshold, question mix, and retake policy. This draft allows a retake to count as a pass when it meets the approved threshold. Any restriction on field submissions requires a separate decision.
- Confirm required safety record fields and detailed safe work permit forms and approval workflow. The screenshots show the permit request and work completion menu entries.
- Confirm whether to include incident case registration and lookup, separate periodic and ad hoc assessment types, a standalone work schedule view, and rules for future-dated additional hazard instructions. Confirm the AI input source and allowed review outcomes for additional hazards.
- Approve the risk scoring policy, training response guidance, AI provider, and permitted handling of site photos. Confirm the example thresholds and due dates from the baseline HTML before production use.
- Confirm how work stoppages are communicated on site, who may authorize work to resume, and the approval procedure. The current scope covers recording and displaying work stoppages in the platform.
