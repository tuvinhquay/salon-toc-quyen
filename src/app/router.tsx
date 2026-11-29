import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router'
import { DashboardPage, ModulePage, RootLayout } from './App'
import { navigation } from './navigation'
import { EmployeeWorkspacePreview } from './EmployeeWorkspacePreview'

const rootRoute = createRootRoute({ component: RootLayout })
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: DashboardPage,
})
const moduleRoutes = navigation
  .filter((item) => item.to !== '/')
  .map((item) => createRoute({
    getParentRoute: () => rootRoute,
    path: item.to,
    component: () => <ModulePage item={item} />,
  }))

const employeePreviewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/employee-preview',
  component: EmployeeWorkspacePreview,
})

const routeTree = rootRoute.addChildren([indexRoute, employeePreviewRoute, ...moduleRoutes])

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  defaultPreloadStaleTime: 0,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
