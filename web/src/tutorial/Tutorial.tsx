import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronRight } from 'lucide-react'
import { useId, useRef, useState, type ReactNode } from 'react'
import { format, preset, type Setup } from '../model'
import { QueueExample } from '../overview/QueueExample'
import { type ReplayExample } from '../overview/Overview'
import { inventoryStudy } from '../research/model'
import { tutorialLessons, type LessonId, type TutorialProgress } from './model'
import './tutorial.css'

function KnowledgeCheck({ question, choices, answer, explanation }: {
  question: string
  choices: readonly [string, string]
  answer: number
  explanation: string
}) {
  const [picked, setPicked] = useState<number | null>(null)
  const id = useId()
  return <section className="tutorial-exercise" aria-labelledby={id}>
    <h3 id={id}>{question}</h3>
    <div className="tutorial-choices" role="group" aria-labelledby={id}>
      {choices.map((choice, index) => <button key={choice} type="button" className="secondary"
        aria-pressed={picked === index} onClick={() => setPicked(index)}>{choice}</button>)}
    </div>
    {picked !== null && <p className="tutorial-answer" role="status">
      {picked === answer ? 'Correct. ' : 'Try the reasoning below. '}{explanation}
    </p>}
  </section>
}

function InventoryExercise() {
  const [inventory, setInventory] = useState(4)
  const [move, setMove] = useState(-4)
  return <section className="tutorial-exercise" aria-labelledby="inventory-exercise-title">
    <h3 id="inventory-exercise-title">What does the price move cost you?</h3>
    <div className="tutorial-inputs">
      <label>Starting inventory
        <select value={inventory} onChange={event => setInventory(Number(event.target.value))}>
          <option value={4}>Long 4 units</option><option value={0}>Flat</option><option value={-4}>Short 4 units</option>
        </select>
      </label>
      <label>Reference price move
        <select value={move} onChange={event => setMove(Number(event.target.value))}>
          <option value={-4}>Down 4 ticks</option><option value={4}>Up 4 ticks</option>
        </select>
      </label>
    </div>
    <output className="tutorial-formula">
      {format(inventory, 0, true)} units × {format(move, 0, true)} ticks
      <strong>{format(inventory * move, 0, true)} tick × unit</strong>
    </output>
  </section>
}

type LabAction =
  | { type: 'replay'; setup: Setup; tick?: number }
  | { type: 'research' }

const lessonContent: Record<LessonId, {
  summary: string
  explanation: ReactNode
  task: string
  actionLabel: string
}> = {
  markout: {
    summary: 'A market maker posts a bid to buy and an ask to sell. The difference between the two is the spread.',
    explanation: <p>A fill can earn an edge versus the market reference at execution. A <strong>markout</strong> values that same fill against a later reference, with the sign adjusted for whether the maker bought or sold.</p>,
    task: 'Open the fill comparison, then choose +2 s to see how the same execution looks after the reference moves.',
    actionLabel: 'Inspect the example fill',
  },
  queue: {
    summary: 'The best available price trades first. When orders share that price, the earliest resting order has priority in this simulator.',
    explanation: <p>Moving your ask one tick lower can put you ahead of the queue. You also earn one tick less per unit at that price. The trade-off is between execution probability and edge.</p>,
    task: 'Compare the live ask and executed units against the same incoming buy order. Switch the order book between Baseline and Variant.',
    actionLabel: 'Replay the queue example',
  },
  inventory: {
    summary: 'Inventory is the position left after fills. A long position gains when the reference rises and loses when it falls.',
    explanation: <p>Marked P&L combines execution edge, inventory revaluation and fees. A quoting rule can make it easier to reduce an existing position. At session end, <strong>closeout P&L</strong> estimates the cost of trading against visible depth.</p>,
    task: 'Compare Inventory and P&L on the chart. Open Diagnostics → Quote signals, then select Variant to inspect its inventory-aware bid and ask.',
    actionLabel: 'Compare inventory policies',
  },
  research: {
    summary: 'A paired experiment runs two rules against the same market tape. Running more seeds tests whether the difference repeats.',
    explanation: <p>Use search seeds to choose a configuration and separate holdout seeds to evaluate the winner. Set a minimum filled volume when you need the strategy to stay active.</p>,
    task: 'In Parameter sweep, load the inventory example and run the sweep. Read the holdout verdict, then replay its first seed to trace the result back to the tape.',
    actionLabel: 'Open Research Lab',
  },
}

function MarkoutCheck({ example }: { example: ReplayExample | null }) {
  // The fallback is a worked example using the same fixed teaching scenario as the overview.
  const fill = example?.fill.price ?? 10002
  const reference = example?.fill.reference ?? 10000
  const later = example?.fill.futureReference ?? 10014
  const edge = fill - reference
  const markout = fill - later
  const displayPrice = (ticks: number) => (ticks / 100).toFixed(2)
  return <>
    <dl className="tutorial-prices">
      <div><dt>Maker sells at</dt><dd>{displayPrice(fill)}</dd></div>
      <div><dt>Reference at fill</dt><dd>{displayPrice(reference)}</dd></div>
      <div><dt>Reference 2 s later</dt><dd>{displayPrice(later)}</dd></div>
    </dl>
    <KnowledgeCheck question="What is the maker’s 2 s markout?"
      choices={[format(edge, 0, true) + ' ticks', format(markout, 0, true) + ' ticks']} answer={1}
      explanation={`For a maker sell, subtract the later reference from the sale price. ${displayPrice(fill)} − ${displayPrice(later)} = ${displayPrice(markout)}, or ${format(markout, 0, true)} ticks.`} />
  </>
}

export function Tutorial({ progress, example, replayBusy, onLesson, onFinish, onExplore, onLab }: {
  progress: TutorialProgress
  example: ReplayExample | null
  replayBusy: boolean
  onLesson: (id: LessonId) => void
  onFinish: () => void
  onExplore: () => void
  onLab: (action: LabAction, task: string) => void
}) {
  const id = progress.status === 'learning' ? progress.lesson : tutorialLessons[0].id
  const index = tutorialLessons.findIndex(lesson => lesson.id === id)
  const lesson = tutorialLessons[index]
  const content = lessonContent[id]
  const heading = useRef<HTMLHeadingElement>(null)
  const next = tutorialLessons[index + 1]
  const previous = tutorialLessons[index - 1]

  function focusLesson() {
    requestAnimationFrame(() => heading.current?.focus())
  }

  function navigate(target: LessonId) {
    onLesson(target)
    focusLesson()
  }

  function openLab() {
    switch (id) {
      case 'markout':
        onLab({ type: 'replay', setup: preset('ADVERSE'), tick: example?.fill.tick ?? 8 }, content.task)
        break
      case 'queue':
        onLab({ type: 'replay', setup: preset('QUEUE'), tick: 11 }, content.task)
        break
      case 'inventory': {
        const { setup } = inventoryStudy()
        onLab({ type: 'replay', setup: { ...setup, b: { ...setup.b,
          policy: { ...setup.b.policy, inventoryRisk: 5 } } } }, content.task)
        break
      }
      case 'research':
        onLab({ type: 'research' }, content.task)
    }
  }

  return <div className="tutorial">
    <header className="page-head tutorial-head">
      <div><h1>Tutorial</h1><p>Learn how a quote becomes an execution, then test a rule across markets.</p></div>
      {progress.status !== 'finished' && <button className="secondary" type="button" onClick={onExplore}>Explore on my own <ArrowRight size={15} /></button>}
    </header>
    <div className="tutorial-layout">
      <nav className="tutorial-nav" aria-label="Tutorial lessons">
        <ol>
          {tutorialLessons.map((item, position) => <li key={item.id}>
            <button type="button" aria-current={progress.status !== 'finished' && id === item.id ? 'step' : undefined}
              onClick={() => navigate(item.id)}>
              <span className="lesson-index">{position + 1}</span><span>{item.title}</span><ChevronRight size={15} aria-hidden="true" />
            </button>
          </li>)}
        </ol>
      </nav>
      {progress.status === 'finished' ? <section className="tutorial-sheet tutorial-finished">
        <Check size={24} aria-hidden="true" />
        <h2 tabIndex={-1} ref={heading}>Tutorial complete</h2>
        <p>Use the Workbench to compare rules, Market Studio to build synthetic tapes, or Stock Replay to examine a recorded session. Save an event to the Notebook to revisit its evidence.</p>
        <div className="tutorial-choices">
          <button className="primary" type="button" onClick={onExplore}>Open Workbench <ArrowRight size={16} /></button>
          <button className="secondary" type="button" onClick={() => navigate(tutorialLessons[0].id)}>Review tutorial</button>
        </div>
      </section> : <article className="tutorial-sheet">
        <header className="tutorial-lesson-head">
          <p>Lesson {index + 1} of {tutorialLessons.length}</p>
          <h2 tabIndex={-1} ref={heading}>{lesson.title}</h2>
        </header>
        <div className="tutorial-lesson-body" key={id}>
          <p>{content.summary}</p>
          {content.explanation}
          {id === 'markout' && <MarkoutCheck example={example} />}
          {id === 'queue' && <QueueExample />}
          {id === 'inventory' && <InventoryExercise />}
          {id === 'research' && <KnowledgeCheck question="Which seeds can rank candidates before the holdout?"
            choices={['Search seeds', 'Holdout seeds']} answer={0}
            explanation="Rank candidates on the search split. Evaluate the selected rule once on the separate holdout split." />}
          <section className="tutorial-lab">
            <div><h3><BookOpen size={16} aria-hidden="true" /> In the lab</h3><p>{content.task}</p></div>
            <button className="secondary" type="button" disabled={replayBusy && id !== 'research'} onClick={openLab}>
              {content.actionLabel} <ArrowRight size={14} />
            </button>
          </section>
        </div>
        <div className="tutorial-navigation">
          {previous && <button className="secondary" type="button" onClick={() => navigate(previous.id)}><ArrowLeft size={16} /> Previous lesson</button>}
          <button className="primary" type="button" onClick={() => {
            if (next) navigate(next.id)
            else { onFinish(); focusLesson() }
          }}>{next ? 'Next lesson' : 'Finish tutorial'} {next ? <ArrowRight size={16} /> : <Check size={16} />}</button>
        </div>
      </article>}
    </div>
  </div>
}
