import { useEffect, useState } from 'react'

import {
  Article,
  DarkMode,
  EditNote,
  Error,
  Flag,
  Help,
  LightMode,
  Logout,
  ManageAccounts,
  Settings,
  SettingsBrightness,
} from '@mui/icons-material'
import {
  Box,
  Collapse,
  Divider,
  Drawer,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  useColorScheme,
  useMediaQuery,
} from '@mui/material'
import { useConfirm } from 'material-ui-confirm'
import AccountBoxMultipleOutline from 'mdi-material-ui/AccountBoxMultipleOutline'

import { Link, routes, useMatch } from '@cedarjs/router'

import { hardLogOut, useAuth } from 'src/auth'
import HasRoleAccess from 'src/components/utils/HasRoleAccess'
import { LEFT_DRAWER_WIDTH, LEFT_DRAWER_WIDTH_SMALL } from 'src/lib/AppContext'
import dayjs from 'src/lib/dayjs'

const NavDrawer = ({ navOpen }) => {
  const { currentUser, logOut } = useAuth()
  const { mode, setMode } = useColorScheme()
  const supportsHover = useMediaQuery('(hover: hover)')

  const [expires, setExpires] = useState({})
  const [isHovered, setIsHovered] = useState(false)
  const confirm = useConfirm()

  const effectiveNavOpen = isHovered || navOpen

  const handleMouseEnter = () => {
    if (!navOpen && supportsHover) {
      setIsHovered(true)
    }
  }

  const handleMouseLeave = () => {
    if (!navOpen && supportsHover) {
      setIsHovered(false)
    }
  }

  const pages = [
    [
      'arrests',
      'Arrests',
      <AccountBoxMultipleOutline key="arrests" />,
      'Operator',
    ],
    ['actions', 'Actions', <Flag key="actions" />, 'Operator'],
    ['logs', 'Logs', <EditNote key="logs" />, 'Operator'],
    ['documents', 'Documents', <Article key="documents" />, 'Restricted'],
    ['help', 'Help', <Help key="help" />, 'Restricted'],
    ['admin', 'Admin', <Settings key="admin" />, 'Coordinator'],
  ]
  const themeModes = [
    ['light', LightMode],
    ['system', SettingsBrightness],
    ['dark', DarkMode],
  ]

  const { expiresAt } = currentUser

  useEffect(() => {
    if (expiresAt) {
      const expiringSoon = dayjs(expiresAt).isBefore(dayjs().add(1, 'week'))
      const hasExpired = dayjs().isAfter(dayjs(expiresAt))
      setExpires({
        expiring: `Your access to arrestee data ${hasExpired ? 'expired' : 'will expire'} on ${dayjs(expiresAt).tz().format('lll')}`,
        expiringSoon,
      })
    }
  }, [expiresAt, setExpires])

  const LogoutIcon = expires.expiringSoon ? <Error color="error" /> : <Logout />
  const width = effectiveNavOpen ? LEFT_DRAWER_WIDTH : LEFT_DRAWER_WIDTH_SMALL

  return (
    <Drawer
      variant="permanent"
      anchor="left"
      open={effectiveNavOpen}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      sx={(theme) => ({
        width: navOpen ? width : LEFT_DRAWER_WIDTH_SMALL,
        transition: theme.transitions.create('width', {
          easing: theme.transitions.easing.sharp,
          duration: theme.transitions.duration.enteringScreen,
        }),
        '& .MuiTypography-root': {
          whiteSpace: 'nowrap',
        },
        '& .MuiDrawer-paper': {
          width,
          marginTop: '48px',
          height: 'calc(100vh - 48px)',
          overflowX: 'hidden',
          zIndex: 1099,
          transition: theme.transitions.create('width', {
            easing: theme.transitions.easing.sharp,
            duration: theme.transitions.duration.enteringScreen,
          }),
        },
      })}
    >
      <Box
        sx={{
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <List sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column' }}>
          {pages.map(([route, label, Icon, accessRole]) => (
            <NavMenuItem
              key={route}
              route={route}
              label={label}
              Icon={Icon}
              accessRole={accessRole}
            />
          ))}
          <Divider component={'li'} sx={{ m: 1 }} />
          <NavMenuItem
            route="userProfile"
            label="Profile"
            Icon={<ManageAccounts key="userProfile" />}
          />
          <Tooltip
            title={
              <Stack>
                <span>Logged in as {currentUser.name}</span>
                {<span>{expires.expiring}</span>}
              </Stack>
            }
          >
            <span>
              <NavMenuItem
                onClick={async () => {
                  const { confirmed } = await confirm({
                    title: 'Are you sure you want to sign out?',
                    confirmationText: 'Sign out',
                  })
                  if (confirmed) {
                    hardLogOut(logOut)
                  }
                }}
                label="Sign out"
                Icon={LogoutIcon}
              />
            </span>
          </Tooltip>
          <ListItem sx={{ px: 1, py: 0, flexGrow: 1, alignItems: 'flex-end' }}>
            <ListItemText sx={{ textAlign: 'center' }}>
              <ToggleButtonGroup
                value={mode}
                exclusive
                onChange={(_, value) => value && setMode(value)}
                size="x-small"
                sx={{
                  '& .MuiToggleButton-root': {
                    borderRadius: effectiveNavOpen ? undefined : 1,
                    mx: effectiveNavOpen ? undefined : 0,
                    borderColor: effectiveNavOpen
                      ? undefined
                      : 'var(--mui-palette-divider)',
                  },
                }}
              >
                {themeModes.map(([value, Icon]) => (
                  <Collapse
                    orientation="horizontal"
                    key={value}
                    in={effectiveNavOpen || value == mode}
                  >
                    <Tooltip
                      title={`Set theme to ${value === 'system' ? 'system default' : `${value} mode`}`}
                    >
                      <ToggleButton key={value} value={value}>
                        <Icon size="inherit" />
                      </ToggleButton>
                    </Tooltip>
                  </Collapse>
                ))}
              </ToggleButtonGroup>
            </ListItemText>
          </ListItem>
        </List>
      </Box>
    </Drawer>
  )
}

const NavMenuItem = ({ route, label, Icon, accessRole, ...props }) => {
  const to = route && routes[route] ? routes[route]() : 'FAKE_ROUTE'
  const matchInfo = useMatch(to, { matchSubPaths: true })
  const isActive = matchInfo.match
  return (
    <HasRoleAccess requiredRole={accessRole}>
      <ListItem sx={{ px: 1, py: 0 }}>
        <ListItemButton
          selected={isActive}
          component={to !== 'FAKE_ROUTE' ? Link : 'div'}
          to={route ? to : undefined}
          sx={{
            borderRadius: 2,
            px: 'calc(1.4* 8px)',
            height: '48px',
            '.MuiListItemIcon-root': {
              flexShrink: 0,
              display: 'inline-flex',
              minWidth: '34px',
              marginRight: 'calc(1.3* 8px)',
            },
            '&.Mui-selected': {
              '& .MuiListItemIcon-root': {
                color: 'primary.main',
              },
              '& .MuiListItemText-primary': {
                color: 'primary.main',
              },
            },
          }}
          {...props}
        >
          <ListItemIcon>{Icon}</ListItemIcon>
          <ListItemText primary={label} />
        </ListItemButton>
      </ListItem>
    </HasRoleAccess>
  )
}

export default NavDrawer
