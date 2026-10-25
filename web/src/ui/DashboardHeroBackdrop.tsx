import classroom from '@/assets/site/home/imgRectangle14.webp';
import s from './DashboardHeroBackdrop.module.css';

/** Decorative artwork is independent of the dashboard's content layout. */
export function DashboardHeroBackdrop() {
  return <div className={s.backdrop} aria-hidden="true">
    <span className={s.mint} />
    <span className={s.yellow} />
    <img className={s.photo} src={classroom} alt="" />
  </div>;
}
