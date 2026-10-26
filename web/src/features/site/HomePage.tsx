import { Link } from 'react-router';
import { useI18n } from '@/i18n';
import { buttonClass } from '@/ui';
import hero from '@/assets/site/home/imgRectangle14.webp';
import school from '@/assets/site/home/imgRectangle8.webp';
import teacher from '@/assets/site/home/imgRectangle15.webp';
import student from '@/assets/site/home/imgRectangle16.webp';
import circle from '@/assets/site/home/imgEllipse19.svg';
import circle2 from '@/assets/site/home/imgEllipse20.svg';
import arrow from '@/assets/site/home/imgArrowRight.svg';
import heroIcon from '@/assets/site/home/imgIcon.svg';
import { SiteLayout, siteStyles as s } from './SiteLayout';
export function HomePage() {
  const { t } = useI18n();
  return <SiteLayout><section className={s.hero}>
    <div className={s.heroCopy}><h1>{t('site.hero.line1')}<br />{t('site.hero.line2')}<br /><span>{t('site.hero.line3')}<br />{t('site.hero.line4')}</span></h1><p>{t('v2.heroBody')}</p>
      <Link to="/registro" className={`${buttonClass()} ${s.compact}`}>{t('v2.join')}</Link></div>
    <div className={s.heroArt}><img className={s.heroCircle} src={circle} alt="" /><div className={s.heroGreen} /><div className={s.heroPhoto}><img src={hero} alt={t('v2.classroomAlt')} /></div></div>
  <img className={s.heroSmallIcon} src={heroIcon} alt="" /></section>
  <section className={s.roles} aria-labelledby="roles-title">
    <div className={s.sectionHeading}><p className={s.overline}>{t('v2.start')}</p><h2 id="roles-title">{t('v2.continue')}</h2><p>{t('v2.chooseRole')}</p></div>
    <div className={s.roleCards}><img className={s.rolesCircle} src={circle} alt="" /><div className={s.rolesGreen} />{([{role:'docente', image:teacher, title:'teacher', cta:'teacherCta', alt:'teacherAlt'}, {role:'estudiante', image:student, title:'student', cta:'studentCta', alt:'studentAlt'}] as const).map(card => <article className={s.roleCard} key={card.role}>
      <img className={s.rolePhoto} src={card.image} loading="lazy" alt={t(`v2.${card.alt}`)} /><h3>{t(`v2.${card.title}`)}</h3><Link className={`${buttonClass()} ${s.pill}`} to={`/ingresar?next=%2F${card.role}`}>{t(`v2.${card.cta}`)}<img src={arrow} alt="" /></Link>
    </article>)}</div>
  </section>
  <section className={s.schoolPromo} id="escuelas"><img className={s.promoCircle1} src={circle2} alt="" /><img className={s.promoCircle2} src={circle2} alt="" />
    <div className={s.promoCopy}><h2>{t('v2.schoolTitle')}<br />{t('v2.schoolIn')} <span>ArcadIA</span></h2><p>{t('v2.schoolBody')}</p><Link to="/contacto?tipo=escuela" className={`${buttonClass()} ${s.compact}`}>{t('v2.join')}</Link></div>
    <img className={s.schoolPhoto} src={school} loading="lazy" alt={t('v2.classroomAlt')} />
  </section></SiteLayout>;
}
