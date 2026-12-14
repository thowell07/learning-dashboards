// Copy for Hypotheticals, the issue spotter study mode on the map.
// Taken from the approved shared data file. Every fact pattern is invented and written in the third person.
// The written questions for each stop come from that stop's brief at runtime (BRIEFS[n].ask), so they have one source.

export const MODE = {
  name: 'Hypotheticals',
  heading: 'Spot the stops',
  intro: 'Six invented fact patterns. Read one, mark the stops in play, then check the answer.',
  standing: 'Every fact pattern is invented for study. Any resemblance to a real company or product is coincidental.',
  steps: ['Read the facts', 'Mark the stops in play', 'Check the answer'],
  mapEntry: 'Work through a hypothetical',
  check: 'Check the answer',
  reveal: 'Show the answer',
  again: 'Clear and try again',
  spotted: 'Spotted',
  missed: 'Missed',
  extra: 'Marked, outside the answer',
  extraNote: 'A stop outside the answer can still be defensible. The answer names the stops that matter most on these facts.',
  sheetHeading: 'Study sheet',
  questionsHeading: (party) => 'Questions ' + party + ' should ask',
  ownWords: 'In your own words',
};

// Six written hypotheticals. `stops` is the answer in study order. `asks` index into that stop's three written questions.
export const HYPOS = [
  {
    id: 'vendor-chat',
    title: 'A retailer is offered a chat assistant',
    party: 'Harrow & Pike',
    facts: 'Harrow & Pike, an invented regional retailer, is offered a hosted chat assistant for its staff. The vendor proposes its standard terms and quotes a benchmark score of 92 percent.',
    stops: [
      { n: 11, why: 'Every system that keeps a copy of a prompt has its own retention rule. The first job is to find the copies.', asks: [0, 1] },
      { n: 6, why: 'A promise about training covers one pipe. Retention, logging, and human review are separate terms.', asks: [0, 1] },
      { n: 4, why: 'Fluent answers arrive unchecked unless a separate step checks them against a source.', asks: [1, 2] },
      { n: 7, why: 'The product name is a pointer. It can point at a different model next quarter.', asks: [0, 2] },
      { n: 13, why: 'The 92 percent was measured on someone else’s test set, by someone else’s grader.', asks: [0, 2] },
    ],
  },
  {
    id: 'agent-email',
    title: 'A freight firm wants an agent in its mailbox',
    party: 'Calder Freight',
    facts: 'Calder Freight, an invented logistics firm, wants an agent that reads its shared mailbox and its files, then drafts replies, files documents, and sends messages.',
    stops: [
      { n: 10, why: 'Authority to act is a setting in the harness. The open question is which actions run without a person.', asks: [0, 1, 2] },
      { n: 12, why: 'Anything the agent reads can carry an instruction. A mailbox makes every sender a possible author of one.', asks: [0, 1, 2] },
      { n: 14, why: 'Review and logging decide whether a bad action is caught, and whether it can be reconstructed later.', asks: [1, 2] },
      { n: 11, why: 'Connecting a mailbox creates new copies of its contents in new systems.', asks: [0] },
      { n: 8, why: 'An instruction given early in a long session can fall out of the window before the agent acts.', asks: [2] },
    ],
  },
  {
    id: 'doc-search',
    title: 'A hospital network plans a search tool over its policies',
    party: 'Lindqvist Health',
    facts: 'Lindqvist Health, an invented hospital network, plans a tool that answers staff questions from its policy documents. The documents go into a store, and the tool retrieves passages and writes an answer from them.',
    stops: [
      { n: 9, why: 'Retrieval ranks by similarity. Nothing in the ranking knows which document is current or who may see it.', asks: [0, 1, 2] },
      { n: 2, why: 'The store holds derived copies of every document. Deleting the file leaves them in place.', asks: [0, 1] },
      { n: 3, why: 'A citation shows that a source exists in the store. The passage the answer used is the thing to see.', asks: [2] },
      { n: 11, why: 'The store, the caches, and the logs each hold a copy under their own rule.', asks: [2] },
      { n: 13, why: 'Accuracy on a vendor’s documents says little about accuracy on these.', asks: [2] },
    ],
  },
  {
    id: 'version-change',
    title: 'A software vendor moves its customers to a new model',
    party: 'a Tessaly customer',
    facts: 'Tessaly, an invented software vendor, tells its customers that its assistant will move to a new model version next month. Some customers notice that the answers have already changed.',
    stops: [
      { n: 7, why: 'The first question is whether the product calls a pinned version or an alias the vendor can move.', asks: [0, 1, 2] },
      { n: 13, why: 'Earlier test results describe the earlier model. The new one needs its own run.', asks: [1, 2] },
      { n: 6, why: 'A new version changes the weights. The system prompt and the retrieval setup were tuned for the old ones.', asks: [0] },
      { n: 14, why: 'The logs should show which version wrote each answer, before and after the change.', asks: [2] },
    ],
  },
  {
    id: 'relied-on-output',
    title: 'A summary with an unchecked citation reaches a customer',
    party: 'Marrow Lane',
    facts: 'At Marrow Lane, an invented consultancy, a model wrote a summary of a long report and included a citation. The summary went to a customer before anyone checked it.',
    stops: [
      { n: 4, why: 'The answer was drawn one token at a time. No step in that draw consulted a source.', asks: [1, 2] },
      { n: 9, why: 'If the tool retrieved documents, the passages it used are the first thing to pull.', asks: [1] },
      { n: 3, why: 'A long input can lose its middle. Where the key passage sat matters.', asks: [2] },
      { n: 14, why: 'The review step and the logs show who saw the output before it left, and what the system recorded.', asks: [1, 2] },
      { n: 8, why: 'The context on that call is the full record of what the model could see when it wrote the answer.', asks: [2] },
    ],
  },
  {
    id: 'no-training',
    title: 'A publisher signs a no-training clause',
    party: 'Quillon Press',
    facts: 'Quillon Press, an invented publisher, signs terms that say the vendor does not train on customer data. Its editors then load manuscripts into the vendor’s search feature.',
    stops: [
      { n: 6, why: 'Training is one of three levers. The clause speaks to that lever alone.', asks: [1, 2] },
      { n: 11, why: 'Stored conversations, retrieval stores, and logs keep copies whether or not anyone trains on them.', asks: [0, 2] },
      { n: 5, why: 'Training changes weights and leaves no document behind, so a later deletion request cannot reach it.', asks: [2] },
      { n: 2, why: 'Embeddings are derived copies. The open question is whether the clause covers them.', asks: [0, 2] },
    ],
  },
];

// The live model is a study partner in the private edition only. Its words are teal and unreviewed.
export const LIVE = {
  sendNotice: 'What you type leaves this device and goes to the model provider. Explain the idea in general terms.',
  offNote: 'Live model off. The six written hypotheticals are complete without it.',
  errorNote: 'The model did not answer. The six written hypotheticals are complete without it.',
  unreviewed: 'Written by the live model. Unreviewed.',
  newButton: 'Write a new hypothetical',
  switch: 'Live model',
  waiting: 'Waiting for the model',
  locked: 'The live model is locked on this device.',
  unlock: 'Unlock',
  wrong: 'That passphrase did not match.',
  strong: 'What would a strong answer sound like?',
  added: 'Further questions from the live model',
  sayBack: {
    prompt: 'In two sentences, why does this stop matter on these facts?',
    button: 'Say it back',
    send: 'Send to the model',
  },
};

// The label every model in the app carries. LIVE is the fourth line, shown only in the private edition.
export const LABEL = {
  scripted: 'The six fact patterns and the stops in each answer.',
  real: 'Every written question is the text from that stop’s brief.',
  simplified: 'A real system touches more stops than an answer lists. Each answer names the ones that matter most.',
  live: 'A live model writes new fact patterns and responds to your explanations. Its words are shown in teal and are unreviewed.',
};

export const SHEET = {
  heading: 'Study sheet',
  footer: 'Study material from Inside the Machine. Invented example. General principles only. Carries no legal advice.',
  invented: 'Invented example. Any resemblance to a real company or product is coincidental.',
};
