import * as React from 'react'
import { createRoot } from 'react-dom/client'

import '@/css/tailwind.css'
import '@/css/tailwind-utils.css'
import Popup from '@/components/Popup'
import { OAuth } from '@/services/google/oauth'
import { Analytics } from '@/services/analytics'

Analytics.init()

document.addEventListener(
  'DOMContentLoaded',
  async function () {
    Analytics.track('launch', 'index')
    await OAuth.initialize().catch(() => console.warn('Google authentication migration failed'))
    const root = createRoot(document.getElementById('popup'))
    root.render(<Popup />)
  },
  false,
)
