// ---------------------------------------------------------------------------
// VER-007: what staff are told before automatic checks run on their work
// ---------------------------------------------------------------------------
// Approved by yves on 2026-12-11, for any market: no country's law is named
// here, because a venue anywhere may send it. Each country's own legal review
// happens before a venue there switches the checks on, and is recorded then.
//
// Sent as an HR policy that needs acknowledging, through the staff documents
// that already exist (0041): the portal already shows it, only the employee
// can acknowledge it, and the date is kept. A second notice system would be a
// second place to forget to look.
//
// The promises in it are the verifier spec's rules (docs/modules/ai-verifier
// /SPEC.md). If one of those rules changes, this text changes with it, and
// automatic-checks.test.ts names each promise so the two are compared.
// ---------------------------------------------------------------------------

/** Bumped whenever the wording changes, so a re-send is a new document. */
export const AUTOMATIC_CHECKS_NOTICE_VERSION = 1;

/** Left in the text until the sender says who staff should ask. */
export const CONTACT_PLACEHOLDER = "[who to ask: a name or address]";

export const AUTOMATIC_CHECKS_NOTICE_TITLE = "Automatic checks on the records you enter";

export function automaticChecksNotice(): string {
  return [
    "This venue uses automatic checks on some of the records kept in this app. This notice explains what is checked, what happens next, and what is never done with it.",
    "",
    "WHAT IS CHECKED",
    "- Food safety records, such as fridge and cooking temperatures: is the reading in range, and was it taken on time?",
    "- Stock counts and deliveries: is a number very different from last time, or entered twice?",
    "- Checklists and prep records: were the steps done in the expected order?",
    "- Photos you are asked to take, such as a label or a delivery's temperature display: can the label be read, and is the display visible?",
    "The venue decides which of these checks are switched on.",
    "",
    "WHAT HAPPENS WHEN SOMETHING LOOKS WRONG",
    "The check does not change your record and does not decide anything. It puts a flag on the record for your supervisor, who looks at it and decides whether there is a problem. Most flags are a reading that needs a second look, not a mistake.",
    "",
    "WHAT IS NEVER DONE",
    "- The checks are about records, not people. There are no scores, rankings or league tables of staff.",
    "- No pay, rota or disciplinary decision is made by the checks. Any such decision is made by a person, in the normal way.",
    "- Your records and photos are never used to train the checking model.",
    "",
    "WHERE IT RUNS, AND WHAT IS KEPT",
    "The checks run on the venue's own tablet or device and work without an internet connection. Photos stay on that device unless the venue has chosen to keep them in its account. For each flag the app keeps which check raised it, the version of the check, and what your supervisor decided, for as long as the record itself is kept.",
    "",
    "YOUR RIGHTS",
    "You can ask your manager to see any flag raised on a record you entered, and what was decided. If you think a flag or a decision about it is wrong, you can ask for it to be looked at again by someone else. Questions about your personal data go to " + CONTACT_PLACEHOLDER + ".",
    "",
    "If the checks change, you will be sent the new notice before they start.",
  ].join("\n");
}

/** True while the sender has not yet said who staff should ask. */
export function noticeNeedsContact(body: string): boolean {
  return body.includes(CONTACT_PLACEHOLDER);
}
