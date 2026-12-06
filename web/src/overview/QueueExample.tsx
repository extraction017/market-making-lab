import { useState } from 'react'

export function QueueExample() {
  const [improved, setImproved] = useState(false)

  return <section className="queue-example" aria-label="Ask priority example">
    <div className="queue-example-head">
      <strong>Who sells the next unit?</strong>
      <div className="segmented" role="group" aria-label="Your ask price">
        <button type="button" aria-pressed={!improved} onClick={() => setImproved(false)}>Same price</button>
        <button type="button" aria-pressed={improved} onClick={() => setImproved(true)}>Improve by one tick</button>
      </div>
    </div>
    <ul className="queue-ladder" data-improved={improved}>
      <li className="queue-earlier" data-first={!improved}><span>Earlier ask</span><strong>100.02</strong></li>
      <li className="queue-yours" data-first={improved}><span>Your ask</span><strong>{improved ? '100.01' : '100.02'}</strong></li>
    </ul>
    <p className="queue-explanation" aria-live="polite">{improved
      ? 'Your ask fills first. The buyer takes the lower price.'
      : 'The earlier ask fills first. At the same price, arrival time decides.'}</p>
  </section>
}
