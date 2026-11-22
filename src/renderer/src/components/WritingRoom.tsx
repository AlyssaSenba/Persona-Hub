import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { WritingShelf } from './WritingShelf';
import { WritingWorkspace } from './WritingWorkspace';

interface Props {
  onNotice: (text: string) => void;
}

export function WritingRoom({ onNotice }: Props) {
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const projectsQuery = useQuery({
    queryKey: ['writing-projects'],
    queryFn: () => window.lab.getWritingProjects(),
  });

  if (activeProjectId) {
    return (
      <WritingWorkspace
        projectId={activeProjectId}
        onBack={() => setActiveProjectId(null)}
        onNotice={onNotice}
      />
    );
  }

  return (
    <WritingShelf
      projects={projectsQuery.data?.projects ?? []}
      loading={projectsQuery.isPending}
      error={projectsQuery.error ? String(projectsQuery.error) : ''}
      onOpen={setActiveProjectId}
      onCreated={(detail) => setActiveProjectId(detail.project.id)}
      onNotice={onNotice}
    />
  );
}
