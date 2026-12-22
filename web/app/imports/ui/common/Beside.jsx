// A part that sits beside the page's work and is not the work: a nudge, a badge, a starter card, Ask Slatebox. When it
// breaks, it alone goes: with no boundary React takes the whole app off the page (a guest's starter card did, 2026-12-21).
//   again     a value that, when it changes, gives a broken part another try (the slate, the selection)
//   instead   ({ error, tryAgain, close }) => what is shown in its place; without it, nothing (and if that breaks, nothing)
//   onBreak   called once it broke
// What broke is kept for page-errors.js, which tells the server. Quiet is for what nobody would miss: a part a person
// asked for, or needs, says that it stopped (guarded.jsx), and what is left is the page's own word (client/main.html).
import React from 'react'

export default class Beside extends React.Component {
  static getDerivedStateFromError(error) { return { broke: { error } } }

  static getDerivedStateFromProps({ again }, state) { return again === state.again ? null : { again, broke: null } }

  constructor(props) {
    super(props)
    this.state = { broke: null, again: props.again }
    this.tryAgain = () => this.setState({ broke: null })
    this.close = () => this.setState({ broke: {} })
  }

  componentDidCatch(error, info) {
    window.sbPage?.note('part', error, info?.componentStack)
    this.props.onBreak?.()
  }

  render() {
    const { broke } = this.state
    if (!broke) return this.props.children
    if (!('error' in broke) || !this.props.instead) return null
    return <Beside>{this.props.instead({ error: broke.error, tryAgain: this.tryAgain, close: this.close })}</Beside>
  }
}
