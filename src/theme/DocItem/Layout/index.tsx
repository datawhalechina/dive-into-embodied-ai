import React, {type ReactNode} from 'react';
import DocItemLayout from '@theme-original/DocItem/Layout';
import type {Props} from '@theme/DocItem/Layout';
import ReadingProgressBar from '@site/src/components/ReadingProgressBar';

export default function ReadingLayout(props: Props): ReactNode {
  return (
    <div className="site-doc-layout">
      <ReadingProgressBar />
      <DocItemLayout {...props} />
    </div>
  );
}
