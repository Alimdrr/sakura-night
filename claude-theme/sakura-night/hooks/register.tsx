import type { Register, ThemeSetArgs } from 'claude-code'

import { makeColors } from './make-colors.js'
import { SCENE } from './scene'

const { theme, problems } = makeColors({
  label: 'Sakura Night',
  only: 'dark',
  roles: { accent: '#ff8cc8', danger: '#ff5c82', success: '#8fd8a4', warning: '#ffd678', pro: '#b9a2ff' },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#0c0616',
        'surface-1': '#130a20',
        'surface-2': '#1a0f2a',
        'surface-3': '#211433',
        'text-primary': '#fbeaf3',
        'text-secondary': '#dcbccd',
        'text-muted': '#b592a8',
      },
    },
  },
})

const LOOK: ThemeSetArgs = {
  colors: theme,
  overrideColorScheme: 'dark',
  backdrop: { scene: 'sakura-night', glass: { blur: 0, tint: '#0a0414', opacity: 0.68 } },
}

const STYLE: ThemeSetArgs['style'] = {
  Heading: { color: '#ffb3da', fontFamily: ['mono'] },
  UserMessage: { color: '#ffeaf4', backgroundColor: '#3a1638', borderColor: '#ff8cc866', borderWidth: 1, radius: 14 },
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const unpainted = problems.find(line => line.startsWith("Desktop won't paint"))

    if (unpainted !== undefined) {
      $.ui.toast(unpainted)
    }

    try {
      await $.theme.set({ ...LOOK, style: STYLE })
    } catch (error) {
      $.ui.log(String(error))
      await $.theme.set(LOOK)
    }

    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') {
      return next(e)
    }

    const { Svg } = $.ui.resolve(e)

    return <Svg source={SCENE} alt="A cherry tree at night drawn in text, with a small samurai and his cat" isInteractive />
  })
}
