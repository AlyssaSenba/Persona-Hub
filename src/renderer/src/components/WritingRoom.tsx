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
    // 书架字数/最近编辑要在每次回到书架时重算，避免写完立刻返回还显示旧值。
    staleTime: 0,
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
