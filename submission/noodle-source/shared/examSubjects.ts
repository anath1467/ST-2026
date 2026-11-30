// The subjects a student can pick before a practice paper is written. Each one has its own profile, which the paper's prompts
// are built from: what a paper in that subject looks like, how its questions are asked, and how its mark scheme is written.
// A past paper or specification the student adds always wins over a profile, which is only what to fall back on.

export type ExamSubjectId = 'general' | 'maths' | 'physics' | 'chemistry' | 'biology' | 'computing' | 'economics' | 'essay' | 'law' | 'psychology' | 'medicine'

export interface ExamSubject {
  id: ExamSubjectId
  /** On the chip. */
  label: string
  /** One line under the chips: what the student gets. */
  hint: string
  /** How the paper is laid out when no past paper shows it: sections, kinds of question, usual length. */
  layout: string
  /** How questions are asked: what they test, the style of the wording and the command words. */
  questions: string
  /** How the model answers are written. */
  scheme: string
}

export const EXAM_SUBJECTS: ExamSubject[] = [
  {
    id: 'general',
    label: 'Not sure',
    hint: 'Noodle works out the style of paper from your notes and documents.',
    layout: '',
    questions: '',
    scheme: '',
  },
  {
    id: 'maths',
    label: 'Maths',
    hint: 'Short technique questions, then long linked problems with "show that" and proof.',
    layout:
      'A first section of short questions on technique, about a third of the marks, then a section of longer questions worth 10 to 20 marks each. Usually 2 to 3 hours, and every question is compulsory unless a choice is stated.',
    questions:
      'Calculation, proof and "show that" questions in the style of university or A level mathematics. The parts of a longer question are linked: a result found or given in one part is used in the next. Test method as well as technique: candidates set a problem up, choose how to solve it and bring topics together, such as partial fractions with integration, or a differential equation from a model. Command words: Find, Show that, Prove, Hence, Evaluate, Solve, Sketch, Determine. State every condition and every given result exactly. Later questions need sustained working, not another short exercise.',
    scheme:
      'Work the solution through line by line and give the final answer, in exact form, at the end of the working. Label every mark as method or accuracy, like [M1] and [A1], so that the marks add up to the marks of the question, and say that a correct method carried on from an earlier slip is still credited.',
  },
  {
    id: 'physics',
    label: 'Physics',
    hint: 'Structured questions built on one physical situation, with derivations and estimates.',
    layout:
      'A first section of multiple choice or short questions on definitions and quick calculations, then structured questions that are each built on one situation, with parts (a) to (e) worth 15 to 20 marks in all. Usually 2 to 3 hours.',
    questions:
      'Each longer question builds on one physical situation, such as a ramp, a circuit, a spring, a collision or a satellite, with every quantity, angle, mass and arrangement given in words. The parts rise from stating a law, through calculating an intermediate quantity the candidate must find for themselves, to deriving a result ("Show that ...") and applying it. Include derivations from first principles, estimates, units and sensible significant figures, and physics joined to mathematics, such as a resistive force that needs a differential equation. Command words: State, Define, Calculate, Derive, Show that, Explain, Estimate, Sketch.',
    scheme:
      'Credit the physical principle, the substitution and the answer with its unit as separate marks. Give answers with units and sensible significant figures, and say that a correct answer carried forward from an earlier error is credited.',
  },
  {
    id: 'chemistry',
    label: 'Chemistry',
    hint: 'Equations, mole calculations, mechanisms and practical data.',
    layout:
      'A first section of multiple choice and short questions on facts, equations and definitions, then structured questions each on a reaction, a compound or an experiment, with calculations and explanations. Usually 2 to 3 hours.',
    questions:
      'Balanced equations with state symbols, mole and concentration calculations, equilibrium, kinetics, energetics, structure and bonding, and mechanisms described in words ("the lone pair on the oxygen attacks the carbon"). Include practical and data questions with a table of results given in the question. Link structure to properties. Command words: State, Explain, Deduce, Calculate, Predict, Suggest, Describe.',
    scheme:
      'Give the correct equation or value first, then the reasoning. Credit units, state symbols and the right number of significant figures where the question asks for them, and credit a correct answer carried forward from an earlier error.',
  },
  {
    id: 'biology',
    label: 'Biology',
    hint: 'Data and experiments to interpret, and extended written answers.',
    layout:
      'A first section of multiple choice and short questions on terms, processes and structures, then structured questions on a set of data or an experiment, and one or two extended response questions worth 10 to 15 marks. Usually 2 hours.',
    questions:
      'Test how processes connect, such as structure and function, cause and effect, and control and feedback, more than recall. Give data, tables and experimental results in the question, as text or a table, for candidates to interpret, calculate from (percentage change, rate, mean) and evaluate, and ask them to design or criticise an experiment. Extended questions ask for a reasoned account that crosses more than one topic. Command words: State, Describe, Explain, Suggest, Compare, Evaluate, Calculate.',
    scheme:
      'List the creditable points one by one, each worth a mark, with the accepted alternatives, and say how many are needed for full marks. For an extended answer, say what a top, a middle and a low answer includes.',
  },
  {
    id: 'computing',
    label: 'Computer science',
    hint: 'Tracing, algorithms, complexity and small designs, with code as plain lines.',
    layout:
      'A first section of short questions on definitions, tracing and complexity, then longer questions on design, algorithms and reasoning, some of which read or write code. Usually 2 hours.',
    questions:
      'Ask candidates to trace and write algorithms in plain pseudocode or the language of the notes, with code written as plain lines of text. Ask for complexity with a justification, a choice of data structure with a reason, an argument that an algorithm is correct, and a small design from a short specification. Give any code, input or data a question needs in the question itself. Include at least one trace that can be done by hand. Command words: State, Trace, Write, Explain, Analyse, Design, Prove, Compare.',
    scheme:
      'Give a complete correct solution or code, with its trace or complexity argument. Say that any correct approach earns the marks, and which features earn them: correct logic, handling of edge cases and the right complexity.',
  },
  {
    id: 'economics',
    label: 'Economics & business',
    hint: 'Data response on a short case, then essays that end in a judgement.',
    layout:
      'A first section of multiple choice and data response questions, then a section of essay questions where the candidate answers one or two from several. Usually 2 to 3 hours.',
    questions:
      'Questions are applied to a short case or data extract given in the question, with a table or numbers to use. They build: define, calculate or apply using the data, explain using a model or a diagram described in words (a curve shifting, and what follows), then evaluate with a supported judgement. Essay questions want arguments on more than one side and a conclusion. Command words: Define, Calculate, Explain, Analyse, Discuss, Evaluate, To what extent.',
    scheme:
      'Mark knowledge, application to the case, analysis (chains of reasoning) and evaluation separately and say what each earns. Give an indicative answer, and mark calculations with their working.',
  },
  {
    id: 'essay',
    label: 'History, politics, philosophy, literature',
    hint: 'A few long essay questions with a choice, and a mark scheme of indicative content.',
    layout:
      'Usually a choice of essay questions, answering two or three from six to eight, and sometimes one source or passage question. Each is worth 20 to 30 marks, so there are few questions. Usually 2 to 3 hours.',
    questions:
      'Open questions that need an argument, not a list of facts: "To what extent ...", "Assess ...", "Discuss ...", "Compare ...". Put a short source, passage or claim in the question where one is needed. Make each question broad enough to be answered from different angles. Ask only about what is in the notes.',
    scheme:
      'There is no single right answer, so write indicative content: the points, evidence and examples a strong answer could use. Say what separates a top, a middle and a low answer, in argument, evidence, structure and judgement, and say that other well argued points are credited.',
  },
  {
    id: 'law',
    label: 'Law',
    hint: 'Problem questions ("Advise X") and essays on a proposition.',
    layout: 'A section of one or two problem questions, each with a full scenario, and a section of essay questions on a statement to discuss. Usually 2 to 3 hours.',
    questions:
      'Problem questions give a full scenario, with people, dates and facts, and end "Advise X". Essay questions give a quotation or proposition to discuss or critically evaluate. Use only the cases and statutes in the notes. Test spotting the issues, applying the rule to the facts and reaching a reasoned conclusion.',
    scheme:
      'For a problem question list the issues, the rule or authority for each, how it applies to the facts and the likely conclusion, and credit a different conclusion that is well reasoned. For an essay give indicative content and what each level of answer looks like.',
  },
  {
    id: 'psychology',
    label: 'Psychology & social science',
    hint: 'Studies and theories to describe and evaluate, research methods and data.',
    layout:
      'A first section of multiple choice and short questions on studies, terms and methods, then research methods and data questions, then essay questions. Usually 2 hours.',
    questions:
      'Describe and evaluate studies and theories from the notes only. Research methods questions put a short description of a study or a table of data in the question and ask about design, variables, sampling, ethics, or a calculation such as a mean or percentage. Evaluation questions ask for strengths and weaknesses, each with a reason. Command words: Outline, Describe, Explain, Evaluate, Discuss, Calculate.',
    scheme:
      'Credit accurate knowledge first, then application to the scenario, then evaluation. List the creditable points with accepted alternatives, and for an extended answer say what a top, a middle and a low answer includes.',
  },
  {
    id: 'medicine',
    label: 'Medicine & health',
    hint: 'Clinical vignettes with single best answer, and short case questions.',
    layout:
      'A first section of single best answer multiple choice questions, each a short clinical vignette, then short structured questions on cases worth 3 to 8 marks each. Usually 2 to 3 hours.',
    questions:
      'A single best answer question is a clinical vignette, with age, presentation and findings, and five options of which one is clearly best. A structured question follows a case: interpret the findings, name the likely cause with its mechanism, and say what to do next and why. Test mechanisms, reasoning and safe decisions rather than obscure facts, and use only what is in the notes.',
    scheme:
      'For a single best answer question name the best option and say why each of the others is wrong. For a case question list the creditable points for each part.',
  },
]

/** The subject with this id, or none for "Not sure", an unknown id, or anything that is not a subject. */
export function examSubject(id: unknown): ExamSubject | undefined {
  const found = EXAM_SUBJECTS.find((s) => s.id === id)
  return found && found.id !== 'general' ? found : undefined
}

/** A subject id from a request body: a known one, or "general". */
export function examSubjectId(id: unknown): ExamSubjectId {
  return EXAM_SUBJECTS.find((s) => s.id === id)?.id ?? 'general'
}
