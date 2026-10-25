import { Link } from 'react-router';
import { useI18n } from '@/i18n';
import { buttonClass } from '@/ui';
import { ContactForm } from './ContactForm';
import { SiteLayout, siteStyles as s } from './SiteLayout';
import styles from './school.module.css';
import photo from '@/assets/site/home/imgRectangle8.webp';
import circle1 from '@/assets/site/school/imgEllipse20.svg';
import circle2 from '@/assets/site/school/imgEllipse21.svg';
import step1 from '@/assets/site/school/imgEllipse11.svg';
import step2 from '@/assets/site/school/imgEllipse12.svg';
import step3 from '@/assets/site/school/imgEllipse13.svg';
import step4 from '@/assets/site/school/imgEllipse14.svg';
import badge from '@/assets/site/school/imgEllipse15.svg';
import cap from '@/assets/site/school/imgVector.svg';
import clip1 from '@/assets/site/school/imgVectorStroke.svg';
import clip2 from '@/assets/site/school/imgVectorStroke1.svg';
import chat1 from '@/assets/site/school/imgVector1.svg';
import chat2 from '@/assets/site/school/imgVector2.svg';
import party from '@/assets/site/school/imgVectorStroke2.svg';
import arrow from '@/assets/site/school/imgIconContainer1.svg';
export function SchoolPage() {
  const { t } = useI18n();
  return <SiteLayout school><div className={styles.school}>
    <section className={`${s.schoolHero} ${styles.hero}`}><div className={styles.heroCopy}><h1>{t('v2.schoolTitle')}<br />{t('v2.schoolIn')} <span>ArcadIA</span></h1><p>{t('v2.schoolBody')}</p></div>
      <div className={styles.heroArt}><img className={styles.circle1} src={circle1} alt="" /><img className={styles.circle2} src={circle2} alt="" /><img className={s.schoolPhoto} src={photo} alt={t('v2.classroomAlt')} /></div>
    </section>
    <section className={styles.steps}><div className={s.sectionHeading}><h2>{t('v2.schoolHow')}</h2><p>{t('v2.schoolHowBody')}</p></div>
      <ol className={styles.stepGrid}>{([1,2,3,4] as const).map((n,i) => <li key={n}>
        <div className={styles.stepArt} aria-hidden="true"><img className={styles.stepBackground} src={[step1,step2,step3,step4][i]} alt="" />
          <span className={styles.number}><img src={badge} alt="" /><span>{n}</span></span>
          {n === 1 && <img className={styles.cap} src={cap} alt="" />}
          {n === 2 && <><img className={styles.clip1} src={clip1} alt="" /><img className={styles.clip2} src={clip2} alt="" /></>}
          {n === 3 && <><img className={styles.chat1} src={chat1} alt="" /><img className={styles.chat2} src={chat2} alt="" /></>}
          {n === 4 && <img className={styles.party} src={party} alt="" />}
        </div><h3>{t(`v2.step${n}`)}</h3><p>{t(`v2.step${n}Body`)}</p>
      </li>)}</ol>
    </section>
    <section className={styles.intake}><div><h2>{t('v2.schoolInfo')}</h2><p className={styles.requiredNote}>{t('v2.requiredFields')}</p><ContactForm school /></div>
      <aside className={styles.help}><h2>{t('v2.questions')}</h2><p>{t('v2.helpBody')}</p><Link to="/contacto" className={`${buttonClass('secondary')} ${s.pill} ${s.outline}`}>{t('v2.contactTeam')}<img src={arrow} alt="" /></Link></aside>
    </section>
  </div></SiteLayout>;
}
