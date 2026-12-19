import { render } from 'preact'
import '@fontsource/figtree/400.css'
import '@fontsource/figtree/600.css'
import '@fontsource/figtree/800.css'
import './styles.css'
import { App } from './app'
import { startServiceWorker } from './lib/device'
import { startErrorReporting } from './lib/hub'

startErrorReporting()
startServiceWorker()
render(<App />, document.getElementById('app')!)
