/**
 * Application Entry Point
 * Bootstraps React and mounts the app
 */

import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { theme } from './styles/design-system'

// Initialize i18n before React renders
import './i18n/config'

// Global styles
const globalStyles = `
  * {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
  }

  html {
    scroll-behavior: smooth;
    overflow-x: hidden;
  }

  body {
    font-family: ${theme.typography.fontFamily.base};
    font-size: ${theme.typography.fontSize.base};
    line-height: ${theme.typography.lineHeight.normal};
    color: ${theme.colors.text.primary};
    background: ${theme.colors.bg.primary};
    overflow-x: hidden;
  }

  h1, h2, h3, h4, h5, h6 {
    font-weight: ${theme.typography.fontWeight.semibold};
  }

  a {
    color: ${theme.colors.semantic.primary};
    text-decoration: none;
  }

  a:hover {
    text-decoration: underline;
  }

  button:hover:not(:disabled) {
    cursor: pointer;
  }

  input:disabled, textarea:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  /*
    Tables (#1099). One density for every list: a single-line row is 44px,
    numbers use tabular figures so the commas line up. From 1100px a table
    wrapper (marked data-table-wrap) stops being its own scroller, so the
    header row can stick to the top of the scrolling page; below that the
    wrapper scrolls sideways as before and the header simply scrolls.
  */
  main table tbody td {
    height: 44px;
    font-variant-numeric: tabular-nums;
  }

  @media (min-width: 1100px) {
    [data-table-wrap] {
      overflow: visible !important;
    }
    [data-table-wrap] thead th {
      position: sticky;
      top: 0;
      z-index: 2;
      background: ${theme.colors.bg.secondary};
    }
  }

  .cb-row-action:focus-visible,
  .cb-row-text-action:focus-visible {
    outline: 2px solid ${theme.colors.semantic.primary};
    outline-offset: 1px;
  }

  /* Scrollbar styling */
  ::-webkit-scrollbar {
    width: 8px;
    height: 8px;
  }

  ::-webkit-scrollbar-track {
    background: ${theme.colors.bg.secondary};
  }

  ::-webkit-scrollbar-thumb {
    background: ${theme.colors.border.light};
    border-radius: 4px;
  }

  ::-webkit-scrollbar-thumb:hover {
    background: ${theme.colors.border.dark};
  }
`

// Inject global styles
const styleSheet = document.createElement('style')
styleSheet.textContent = globalStyles
document.head.appendChild(styleSheet)

// Mount React app
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
