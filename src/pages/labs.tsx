import React from 'react';
import Layout from '@theme/Layout';
import LabsArcade from '@site/src/components/LabsArcade';
import {labsText} from '@site/src/components/LabsArcade/messages';

export default function LabsPage(): React.JSX.Element {
  const text = labsText();
  return (
    <Layout title={text.pageTitle} description={text.pageDescription}>
      <main>
        <LabsArcade />
      </main>
    </Layout>
  );
}
