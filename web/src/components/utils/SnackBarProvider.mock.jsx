import { createContext, useContext } from 'react'

import { vi } from 'vitest'

// Create a mock context for the Snackbar
const SnackbarContext = createContext()

// Mock implementation of the provider
export const MockSnackbarProvider = ({ children }) => {
  const contextValue = {
    openSnackbar: vi.fn(),
    closeSnackbar: vi.fn(),
  }

  return (
    <SnackbarContext.Provider value={contextValue}>
      {children}
    </SnackbarContext.Provider>
  )
}

// Mock hook
export const useSnackbar = () => {
  const context = useContext(SnackbarContext)
  if (!context) {
    throw new Error('useSnackbar must be used within a MockSnackbarProvider')
  }
  return context
}

const displayErrorMock = vi.fn()

export const useDisplayError = () => displayErrorMock

export const _getMockDisplayError = () => displayErrorMock

export const globalDisplayError = vi.fn()

export const SnackBarProvider = MockSnackbarProvider
