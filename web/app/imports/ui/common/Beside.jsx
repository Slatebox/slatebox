// A part that sits beside the page's work and is not the work: a nudge, a badge, a starter card, Ask Slatebox. When it
// breaks, it alone goes: with no boundary React takes the whole app off the page (a guest's starter card did, 2026-12-21).
//   again     a value that, when it changes, gives a broken part another try (the slate, the selection)
//   instead   (tryAgain) => what is shown in its place; without it, nothing
//   onBreak   called once it broke
// What broke is kept for page-errors.js, which tells the server. What a person needs to go on (the slate, a course's bar,
// a payment) is never put in here to vanish without a word: there the page itself says that it stopped (client/main.html).
import React from 'react'

export default class Beside extends React.Component {
  static getDerivedStateFromError() { return { broke: true } }

  static getDerivedStateFromProps({ again }, state) { return again === state.again ? null : { again, broke: false } }

  constructor(props) {
    super(props)
    this.state = { broke: false, again: props.again }
    this.tryAgain = () => this.setState({ broke: false })
  }

  componentDidCatch(error, info) {
    window.sbPage?.note('part', error, info?.componentStack)
    this.props.onBreak?.()
  }

  render() {
    if (!this.state.broke) return this.props.children
    return this.props.instead?.(this.tryAgain) ?? null
  }
}
