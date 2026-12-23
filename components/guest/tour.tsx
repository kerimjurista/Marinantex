'use client';
import { useEffect, useState } from 'react';
import { TourImage } from '@/components/guest/tour-image';
const steps = [
  ['clients', 'Müvekkil', 'Mavi Kıyı Tasarım’ın kartından ilişkili dosyaları bulun.'],
  ['cases', 'Dosya', 'Tasarım bedelinin tahsiline ilişkin dosyayı açın ve notları inceleyin.'],
  ['tasks', 'Görev', 'Teslim tutanağını inceleme görevini takip edin.'],
  ['calendar', 'Takvim', 'Ön inceleme duruşmasını ve teslim tarihlerini aynı takvimde görün.'],
  ['editor', 'Belge', 'UDF Editörü’nde belgelerinizi açın, düzenleyin ve indirin.'],
];
export default function Tour() {
  const [index, select] = useState(0);
  useEffect(() => {
    const elements = document.querySelectorAll('.landing .reveal');
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver((entries) =>
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('seen');
          observer.unobserve(e.target);
        }
      }),
    );
    elements.forEach((e) => observer.observe(e));
    return () => observer.disconnect();
  }, []);
  return (
    <div className="tour">
      <div>
        {steps.map(([, name, detail], i) => (
          <button key={name} aria-pressed={i === index} onClick={() => select(i)}>
            <small>0{i + 1}</small>
            {name}
            {i === index && <span>{detail}</span>}
          </button>
        ))}
      </div>
      <figure>
        <a href={steps[index][0] === 'editor' ? '/tools/udf' : '/dashboard/' + steps[index][0]}>
          <TourImage key={index} name={steps[index][0]} alt={steps[index][1] + ' ekranını aç'} />
        </a>
        <figcaption aria-live="polite">
          {steps[index][1]} ekranı{' '}
          <a href={steps[index][0] === 'editor' ? '/tools/udf' : '/dashboard/' + steps[index][0]}>Uygulamada aç ↗</a>
        </figcaption>
      </figure>
    </div>
  );
}
