import { expect, test } from 'claude-code/testing'

test('the scene is drawn on the desktop app', async $ => {
  const ui = await $.ui.mount({ plugin: 'sakura-night', surface: 'desktop', component: 'Backdrop', props: { scene: 'sakura-night' } })

  expect(await ui.find({ type: 'Svg' })).toBeDefined()
  await ui.unmount()
})
