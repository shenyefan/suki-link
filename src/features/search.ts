import { createContext, useContext } from 'react'

type SearchActions = { filter: string; clear: () => void; open: () => void }
export const SearchContext = createContext<SearchActions | null>(null)
export function useWorkspaceSearch() {
  const search = useContext(SearchContext)
  if (!search) throw new Error('Missing workspace')
  return search
}
