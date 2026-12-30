import {translate} from '@docusaurus/Translate';
import React from 'react';
import Link from '@docusaurus/Link';
import useBrokenLinks from '@docusaurus/useBrokenLinks';
import Layout from '@theme/Layout';
import {ArrowRight, ArrowUpRight, Play, SlidersHorizontal, Move3D, Crosshair} from 'lucide-react';
import HeroInteractiveStage from '@site/src/components/HeroInteractiveStage';
import HomepageFeatures from '@site/src/components/HomepageFeatures';
import HomepageProjects from '@site/src/components/HomepageProjects';
import TranslationNotice from '@site/src/components/TranslationNotice';
import styles from './index.module.css';

const playgrounds = [
  {number: '01', title: translate({message: '调好第一个控制器'}), subtitle: translate({message: 'PD 控制'}), description: translate({id: 'home.pg.pdDesc', message: '调增益，实时看响应与超调。'}), to: '/cs123/pd-playground', icon: SlidersHorizontal},
  {number: '02', title: translate({message: '看懂关节如何运动'}), subtitle: translate({message: '正运动学'}), description: translate({id: 'home.pg.fkDesc', message: '转关节，直观看足端坐标变化。'}), to: '/cs123/fk-playground', icon: Move3D},
  {number: '03', title: translate({message: '让足端走到目标点'}), subtitle: translate({message: '逆运动学'}), description: translate({id: 'home.pg.ikDesc', message: '拖目标点，探索机械腿可达空间。'}), to: '/cs123/ik-playground', icon: Crosshair},
];

function HomepageHeader() {
  return (
    <header className={styles.hero}>
      <div className={styles.heroBackdrop} aria-hidden="true" />
      <div className={styles.heroGrid}>
        <div className={styles.heroCopy}>
          <Link className={styles.eyebrow} to="/docs/introduction/intro">
            <span className={styles.statusDot} aria-hidden="true" />
            {translate({message: 'DATAWHALE · 开源具身智能教程'})}
            <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
          <h1>
            {translate({message: '让机器人，'})}
            <br />
            <span className={styles.heroAccent}>{translate({message: '感知并行动。'})}</span>
          </h1>
          <p className={styles.intro}>
            {translate({id: 'home.heroLead', message: '浏览器零配置玩仿真，从零到一跑通人形、四足与机械臂。'})}
          </p>
          <div className={styles.actions}>
            <Link className="site-button site-button--primary" to="/simulation">
              <Play size={16} aria-hidden="true" />
              {translate({id: 'home.ctaSim', message: '免费玩在线仿真'})}
            </Link>
            <Link className={styles.heroSecondaryBtn} to="/docs/introduction/intro">
              {translate({message: '新手入门'})}
            </Link>
            <a className={styles.heroAnchor} href="#learning-paths">
              {translate({id: 'home.ctaPath', message: '30 秒选路线'})}
              <ArrowRight size={15} aria-hidden="true" />
            </a>
          </div>
          <ul className={styles.heroStats} aria-label={translate({message: '课程特色'})}>
            <li>
              <strong>218</strong>
              <span>{translate({id: 'home.stat.chapters', message: '篇中文章节'})}</span>
            </li>
            <li>
              <strong>19+</strong>
              <span>{translate({id: 'home.stat.labs', message: '交互实验室'})}</span>
            </li>
            <li>
              <strong>13</strong>
              <span>{translate({id: 'home.stat.sandboxes', message: '套纯 CPU 沙盒'})}</span>
              <small>{translate({id: 'home.stat.sandboxesSub', message: '177 项零依赖单测'})}</small>
            </li>
            <li>
              <strong>3</strong>
              <span>{translate({id: 'home.stat.locales', message: '语完整支持'})}</span>
              <small>{translate({id: 'home.stat.localesSub', message: 'ZH · EN · IT'})}</small>
            </li>
          </ul>
        </div>

        <HeroInteractiveStage />
      </div>
    </header>
  );
}

function Playgrounds() {
  return (
    <section className={styles.playgrounds} aria-labelledby="playgrounds-title">
      <div className="home-container">
        <div className="home-section-heading">
          <div>
            <p className="section-kicker">{translate({message: '交互实验'})}</p>
            <h2 id="playgrounds-title">{translate({message: '动一下，原理就清楚了。'})}</h2>
          </div>
          <Link className="site-text-link" to="/simulation">
            {translate({id: 'home.pg.trySim', message: '进入 7 款机器人在线仿真'})}
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </div>
        <div className={styles.playgroundGrid}>
          {playgrounds.map(({number, title, subtitle, description, to, icon: Icon}) => (
            <Link to={to} className={styles.playgroundCard} key={to}>
              <div className={styles.playgroundTop}>
                <Icon size={24} strokeWidth={1.6} aria-hidden="true" />
                <span>CS123 / {number}</span>
              </div>
              <p className={styles.playgroundSubtitle}>{subtitle}</p>
              <h3>{title}</h3>
              <p>{description}</p>
              <span className="site-text-link">{translate({message: '打开实验'})}<ArrowUpRight size={16} aria-hidden="true" /></span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function Community() {
  return (
    <section className={styles.community} aria-labelledby="community-title">
      <div className="home-container">
        <div className={styles.communityInner}>
          <div>
            <p className="section-kicker">{translate({message: '与 DATAWHALE 一起学习'})}</p>
            <h2 id="community-title">{translate({message: '每一次复现，都让开源更进一步。'})}</h2>
            <p>{translate({id: 'home.communityShort', message: '完全免费开源（CC BY-NC-SA 4.0），欢迎提 Issue、分享复现结果或认领专题共建。'})}</p>
          </div>
          <div className={styles.communityLinks}>
            <a className="site-button site-button--primary" href="https://github.com/datawhalechina/dive-into-embodied-ai">
              {translate({message: '在 GitHub 参与共建'})}
              <ArrowUpRight size={18} aria-hidden="true" />
            </a>
            <div>
              <a href="https://github.com/datawhalechina/dive-into-embodied-ai/issues">{translate({message: '反馈问题'})}</a>
              <a href="https://github.com/datawhalechina/dive-into-embodied-ai/discussions">{translate({message: '参与讨论'})}</a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Home(): React.JSX.Element {
  useBrokenLinks().collectAnchor('learning-paths');

  return (
    <Layout wrapperClassName={styles.homeLayout} title={translate({message: '动手学具身智能'})} description={translate({message: 'Datawhale 开源具身智能学习站：具身导论、理论基础与项目实战，连接机器人学习、论文、数据集和开源工具。'})}>
      <main className={styles.home}>
        <HomepageHeader />
        <div id="learning-paths" className={styles.learningPaths}>
          <div className="home-container"><TranslationNotice translated /></div>
          <HomepageFeatures />
        </div>
        <HomepageProjects />
        <Playgrounds />
        <Community />
      </main>
    </Layout>
  );
}
