import { TodayPage } from '@/features/library/TodayPage';
import { ReadingPage } from '@/features/library/ReadingPage';
import { CorkboardPage } from '@/features/library/CorkboardPage';
import { CharactersPage } from '@/features/library/CharactersPage';
import { LocationsPage } from '@/features/library/LocationsPage';
import { ForeshadowsPage } from '@/features/library/ForeshadowsPage';
import { PatchesPage } from '@/features/library/PatchesPage';
import { InspirationsPage } from '@/features/library/InspirationsPage';
import { BoardsPage } from '@/features/library/BoardsPage';
import { ImportExportPage } from '@/features/library/ImportExportPage';
import { SearchPage } from '@/features/library/SearchPage';
import { ExtrasPage } from '@/features/library/ExtrasPage';
import { ChecksPage } from '@/features/library/ChecksPage';
import { AccountPage } from '@/features/settings/AccountPage';

export function ModulePage({ section }: { section: string }) {
  switch (section) {
    case 'today':
      return <TodayPage />;
    case 'reading':
      return <ReadingPage />;
    case 'corkboard':
      return <CorkboardPage />;
    case 'characters':
      return <CharactersPage />;
    case 'locations':
      return <LocationsPage />;
    case 'foreshadows':
      return <ForeshadowsPage />;
    case 'patches':
      return <PatchesPage />;
    case 'inspirations':
      return <InspirationsPage />;
    case 'boards':
      return <BoardsPage />;
    case 'extras':
      return <ExtrasPage />;
    case 'checks':
      return <ChecksPage />;
    case 'search':
      return <SearchPage />;
    case 'io':
      return <ImportExportPage />;
    case 'account':
      return <AccountPage />;
    default:
      return <TodayPage />;
  }
}
