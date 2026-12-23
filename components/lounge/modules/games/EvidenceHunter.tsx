'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { ChevronLeft, Play, Scroll, Star } from 'lucide-react';
import { cn } from '@/utils/cn';

const CELL_COUNT = 20;
const GRID_SIZE = CELL_COUNT * CELL_COUNT;

const playSound: (type: string) => void = () => {};

type Point = { x: number; y: number };
type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

const INITIAL_SNAKE: Point[] = [{ x: 10, y: 10 }];
const INITIAL_FOOD: Point = { x: 15, y: 5 };

function pointKey(point: Point) {
  return `${point.x},${point.y}`;
}

function isOppositeDirection(current: Direction, next: Direction) {
  return (
    (current === 'UP' && next === 'DOWN') ||
    (current === 'DOWN' && next === 'UP') ||
    (current === 'LEFT' && next === 'RIGHT') ||
    (current === 'RIGHT' && next === 'LEFT')
  );
}

export default function EvidenceHunter({ onGameOver, onBack }: { onGameOver: (score: number) => void; onBack: () => void }) {
  const [snake, setSnake] = useState<Point[]>(INITIAL_SNAKE);
  const [food, setFood] = useState(INITIAL_FOOD);
  const [bonus, setBonus] = useState<Point | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [score, setScore] = useState(0);
  
  const directionRef = useRef<Direction>('RIGHT');
  const gameLoopRef = useRef<NodeJS.Timeout | null>(null);
  const bonusTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const scoreRef = useRef(0);

  useEffect(() => {
    scoreRef.current = score;
  }, [score]);

  const getRandomFreeCell = useCallback((blocked: Set<string>): Point | null => {
    if (blocked.size >= GRID_SIZE) {
      return null;
    }

    for (let tries = 0; tries < GRID_SIZE * 2; tries += 1) {
      const point = {
        x: Math.floor(Math.random() * CELL_COUNT),
        y: Math.floor(Math.random() * CELL_COUNT),
      };
      if (!blocked.has(pointKey(point))) {
        return point;
      }
    }

    for (let y = 0; y < CELL_COUNT; y += 1) {
      for (let x = 0; x < CELL_COUNT; x += 1) {
        const point = { x, y };
        if (!blocked.has(pointKey(point))) {
          return point;
        }
      }
    }

    return null;
  }, []);

  const setDirection = useCallback((nextDirection: Direction) => {
    const current = directionRef.current;
    if (isOppositeDirection(current, nextDirection)) {
      return;
    }
    directionRef.current = nextDirection;
  }, []);

  const resetGame = useCallback(() => {
    if (bonusTimeoutRef.current) {
      clearTimeout(bonusTimeoutRef.current);
      bonusTimeoutRef.current = null;
    }

    setSnake(INITIAL_SNAKE);
    setFood(INITIAL_FOOD);
    setBonus(null);
    setScore(0);
    scoreRef.current = 0;
    directionRef.current = 'RIGHT';
  }, []);

  const spawnBonus = useCallback(
    (snakePoints: Point[], currentFood: Point) => {
      if (Math.random() > 0.7) {
        const blocked = new Set(snakePoints.map(pointKey));
        blocked.add(pointKey(currentFood));
        const nextBonus = getRandomFreeCell(blocked);
        if (!nextBonus) return;

        if (bonusTimeoutRef.current) {
          clearTimeout(bonusTimeoutRef.current);
        }
        setBonus(nextBonus);
        bonusTimeoutRef.current = setTimeout(() => {
          setBonus(null);
          bonusTimeoutRef.current = null;
        }, 5000);
      }
    },
    [getRandomFreeCell],
  );

  const moveSnake = useCallback(() => {
    if (!isPlaying) return;

    setSnake(prevSnake => {
      const head = { ...prevSnake[0] };
      switch (directionRef.current) {
        case 'UP': head.y -= 1; break;
        case 'DOWN': head.y += 1; break;
        case 'LEFT': head.x -= 1; break;
        case 'RIGHT': head.x += 1; break;
      }

      if (head.x < 0 || head.x >= CELL_COUNT || head.y < 0 || head.y >= CELL_COUNT || prevSnake.some(s => s.x === head.x && s.y === head.y)) {
        setIsPlaying(false);
        playSound('crash');
        setTimeout(() => onGameOver(scoreRef.current), 0);
        return prevSnake;
      }

      const newSnake = [head, ...prevSnake];

      if (head.x === food.x && head.y === food.y) {
        setScore((s) => {
          const newScore = s + 1;
          scoreRef.current = newScore;
          if (newScore % 5 === 0) {
            spawnBonus(newSnake, food);
          }
          return newScore;
        });
        playSound('score');

        const blocked = new Set(newSnake.map(pointKey));
        if (bonus) blocked.add(pointKey(bonus));
        const nextFood = getRandomFreeCell(blocked);
        if (nextFood) setFood(nextFood);
      } else if (bonus && head.x === bonus.x && head.y === bonus.y) {
        setScore((s) => {
          const newScore = s + 5;
          scoreRef.current = newScore;
          return newScore;
        });
        playSound('score');
        setBonus(null);
        if (bonusTimeoutRef.current) {
          clearTimeout(bonusTimeoutRef.current);
          bonusTimeoutRef.current = null;
        }
      } else {
        newSnake.pop(); 
      }
      return newSnake;
    });
  }, [food, bonus, isPlaying, onGameOver, spawnBonus, getRandomFreeCell]);

  useEffect(() => {
    if (isPlaying) {
      const baseSpeed = 180; 
      const speed = Math.max(80, baseSpeed - (score * 3)); 
      gameLoopRef.current = setInterval(moveSnake, speed);
    }
    return () => {
        if (gameLoopRef.current) clearInterval(gameLoopRef.current);
    };
  }, [isPlaying, moveSnake, score]);

  useEffect(() => {
    return () => {
      if (bonusTimeoutRef.current) {
        clearTimeout(bonusTimeoutRef.current);
      }
    };
  }, []);

  const startGame = () => {
    resetGame();
    setIsPlaying(true);
  };

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp') setDirection('UP');
      if (e.key === 'ArrowDown') setDirection('DOWN');
      if (e.key === 'ArrowLeft') setDirection('LEFT');
      if (e.key === 'ArrowRight') setDirection('RIGHT');
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [setDirection]);

  return (
    <div className="w-full h-full relative bg-slate-900 flex flex-col items-center justify-center overflow-hidden">
       <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'radial-gradient(circle, #3b82f6 1px, transparent 1px)', backgroundSize: '20px 20px' }}></div>
       <div className="absolute top-4 left-4 z-20"><button onClick={onBack} className="p-2 bg-white/10 rounded-full hover:bg-white/20"><ChevronLeft size={20} className="text-white"/></button></div>
       <div className="absolute top-4 right-4 z-20 font-mono text-2xl font-bold text-emerald-400">Delil: {score}</div>
       
       {!isPlaying && score === 0 && (
         <div className="absolute z-30 inset-0 flex flex-col items-center justify-center bg-black/60 backdrop-blur-[2px]">
            <button onClick={startGame} className="bg-emerald-600 px-8 py-3 rounded-full text-white font-bold hover:bg-emerald-500 shadow-lg animate-bounce flex items-center gap-2">
               <Play size={18} fill="currentColor" /> Avı Başlat
            </button>
         </div>
       )}

       <div className="w-[300px] h-[300px] bg-slate-800/80 border-2 border-slate-700 grid relative rounded-xl overflow-hidden shadow-2xl" style={{ gridTemplateColumns: `repeat(${CELL_COUNT}, 1fr)`, gridTemplateRows: `repeat(${CELL_COUNT}, 1fr)` }}>
          {bonus && <div className="absolute flex items-center justify-center animate-spin" style={{ width: '5%', height: '5%', left: `${(bonus.x/CELL_COUNT)*100}%`, top: `${(bonus.y/CELL_COUNT)*100}%`, transition: 'all 0.2s'}}><Star size={14} className="text-amber-400 fill-amber-400" /></div>}
          <div className="absolute bg-emerald-500/20 rounded-full animate-pulse flex items-center justify-center" style={{ width: '5%', height: '5%', left: `${(food.x/CELL_COUNT)*100}%`, top: `${(food.y/CELL_COUNT)*100}%` }}><Scroll size={12} className="text-emerald-400" /></div>
          {snake.map((s, i) => (<div key={`${s.x}-${s.y}-${i}`} className={cn("absolute rounded-sm transition-all duration-75 border-[0.5px] border-black/20", i===0?"bg-blue-400 z-10":"bg-blue-600 opacity-90")} style={{ width: '5%', height: '5%', left: `${(s.x/CELL_COUNT)*100}%`, top: `${(s.y/CELL_COUNT)*100}%` }}></div>))}
       </div>
       
       <div className="mt-4 grid grid-cols-3 gap-2 md:hidden scale-90 opacity-80">
          <div></div><button className="bg-white/10 p-4 rounded-xl" onClick={() => setDirection('UP')}>⬆️</button><div></div>
          <button className="bg-white/10 p-4 rounded-xl" onClick={() => setDirection('LEFT')}>⬅️</button>
          <button className="bg-white/10 p-4 rounded-xl" onClick={() => setDirection('DOWN')}>⬇️</button>
          <button className="bg-white/10 p-4 rounded-xl" onClick={() => setDirection('RIGHT')}>➡️</button>
       </div>
    </div>
  );
}
