import { middleware } from '#start/kernel'
import router from '@adonisjs/core/services/router'

const RulesController = () => import('#controllers/rules_controller')
const PlansController = () => import('#controllers/plans_controller')
const ReadController = () => import('#controllers/read_controller')

router.get('/health', () => ({ ok: true }))

// Every route names exactly the one scope it needs.
const scope = (s: Parameters<typeof middleware.auth>[0]['scope']) => middleware.auth({ scope: s })

router.get('/rules', [RulesController, 'index']).use(scope('rules:read'))
router.get('/rules/:id', [RulesController, 'show']).use(scope('rules:read'))
router.post('/rules', [RulesController, 'store']).use(scope('rules:write'))
router.patch('/rules/:id', [RulesController, 'update']).use(scope('rules:write'))
router.delete('/rules/:id', [RulesController, 'destroy']).use(scope('rules:write'))

router.get('/ad-server/floors', [ReadController, 'adServerFloors']).use(scope('rules:read'))

router.get('/plans', [PlansController, 'index']).use(scope('rules:read'))
router.get('/plans/:id', [PlansController, 'show']).use(scope('rules:read'))
router.post('/plans', [PlansController, 'store']).use(scope('plans:create'))
router.post('/plans/:id/apply', [PlansController, 'apply']).use(scope('plans:apply'))

router.get('/jobs/:id', [ReadController, 'job']).use(scope('rules:read'))
router.get('/audit', [ReadController, 'audit']).use(scope('audit:read'))

// UUID route params: reject anything else before it reaches Postgres.
router.where('id', router.matchers.uuid())
