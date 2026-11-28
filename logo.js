/**
 * ============================================
 *  ИНТЕРАКТИВНЫЙ ЛОГОТИП — logo.js
 *  1. Плавное появление при загрузке
 *  2. 3D-наклон при движении мыши
 *  3. Анимация пульса при клике
 * ============================================
 */

(function() {
    'use strict';

    // ============================================
    //  НАСТРОЙКИ (можно менять под себя)
    // ============================================
    const CONFIG = {
        // 1. Появление
        showDuration: 1200,        // длительность появления (мс)
        showDelay: 200,            // задержка перед появлением (мс)
        initialScale: 0.5,         // начальный масштаб (0.5 = 50%)
        initialBlur: 20,           // начальное размытие (px)

        // 2. 3D-наклон
        tiltMaxAngle: 15,          // максимальный угол наклона (градусы)
        tiltSmoothness: 0.1,       // плавность (0.01 — медленно, 0.3 — резко)
        tiltPerspective: 800,      // глубина перспективы (px)

        // 3. Клик
        clickScale: 1.15,          // масштаб при клике
        clickDuration: 400,        // длительность анимации клика (мс)

        // Плавающая анимация (idle)
        floatAmplitude: 8,         // амплитуда покачивания (px)
        floatSpeed: 2.5,           // скорость покачивания (сек на цикл)

        // Селектор логотипа
        logoSelector: '.logo, #logo, [data-logo], img[src*="logo"]'
    };

    // ============================================
    //  ИНИЦИАЛИЗАЦИЯ
    // ============================================
    let logo = null;
    let isInitialized = false;
    let floatTime = 0;
    let currentTiltX = 0;
    let currentTiltY = 0;
    let targetTiltX = 0;
    let targetTiltY = 0;
    let isClicked = false;

    // Ждём загрузки DOM
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function init() {
        // Ищем логотип
        logo = document.querySelector(CONFIG.logoSelector);

        if (!logo) {
            console.warn('[Logo] Логотип не найден. Добавьте класс .logo или атрибут data-logo к изображению.');
            // Пробуем найти первое изображение
            logo = document.querySelector('img');
            if (!logo) return;
        }

        console.log('[Logo] Инициализация для:', logo);

        // Подготавливаем стили
        prepareStyles();

        // 1. Плавное появление
        showLogo();

        // 2. 3D-наклон при движении мыши
        initTiltEffect();

        // 3. Клик с пульсом
        initClickEffect();

        // Плавающая анимация
        startFloatAnimation();

        isInitialized = true;
    }

    // ============================================
    //  ПОДГОТОВКА СТИЛЕЙ
    // ============================================
    function prepareStyles() {
        // Добавляем необходимые стили
        const style = document.createElement('style');
        style.textContent = `
            .logo-container {
                display: inline-block;
                perspective: ${CONFIG.tiltPerspective}px;
            }

            .logo-animated {
                transition: transform 0.3s ease, filter 0.3s ease;
                will-change: transform, filter;
                cursor: pointer;
                transform-style: preserve-3d;
            }

            .logo-hidden {
                opacity: 0;
                transform: scale(${CONFIG.initialScale});
                filter: blur(${CONFIG.initialBlur}px);
            }

            .logo-visible {
                opacity: 1;
                transform: scale(1);
                filter: blur(0);
            }

            .logo-clicked {
                animation: logoPulse ${CONFIG.clickDuration}ms ease;
            }

            @keyframes logoPulse {
                0% { transform: scale(1); }
                50% { transform: scale(${CONFIG.clickScale}); filter: brightness(1.3); }
                100% { transform: scale(1); filter: brightness(1); }
            }

            .logo-glow {
                filter: drop-shadow(0 0 20px rgba(255, 0, 0, 0.5));
            }
        `;
        document.head.appendChild(style);

        // Обертываем логотип в контейнер для 3D
        const wrapper = document.createElement('div');
        wrapper.className = 'logo-container';
        logo.parentNode.insertBefore(wrapper, logo);
        wrapper.appendChild(logo);

        // Добавляем классы
        logo.classList.add('logo-animated', 'logo-hidden');
    }

    // ============================================
    //  1. ПЛАВНОЕ ПОЯВЛЕНИЕ
    // ============================================
    function showLogo() {
        setTimeout(() => {
            logo.classList.remove('logo-hidden');
            logo.classList.add('logo-visible');
            console.log('[Logo] Появление завершено');
        }, CONFIG.showDelay);
    }

    // ============================================
    //  2. 3D-НАКЛОН ПРИ ДВИЖЕНИИ МЫШИ
    // ============================================
    function initTiltEffect() {
        const container = logo.parentElement;

        container.addEventListener('mousemove', (e) => {
            const rect = container.getBoundingClientRect();
            const centerX = rect.left + rect.width / 2;
            const centerY = rect.top + rect.height / 2;

            // Вычисляем смещение от центра (-1 до 1)
            const offsetX = (e.clientX - centerX) / (rect.width / 2);
            const offsetY = (e.clientY - centerY) / (rect.height / 2);

            // Ограничиваем значения
            const clampedX = Math.max(-1, Math.min(1, offsetX));
            const clampedY = Math.max(-1, Math.min(1, offsetY));

            // Целевые углы наклона
            targetTiltX = -clampedY * CONFIG.tiltMaxAngle;
            targetTiltY = clampedX * CONFIG.tiltMaxAngle;

            // Добавляем свечение при наведении
            logo.classList.add('logo-glow');
        });

        container.addEventListener('mouseleave', () => {
            // Возвращаем в исходное положение
            targetTiltX = 0;
            targetTiltY = 0;
            logo.classList.remove('logo-glow');
        });

        // Плавная анимация наклона
        function updateTilt() {
            // Интерполяция для плавности
            currentTiltX += (targetTiltX - currentTiltX) * CONFIG.tiltSmoothness;
            currentTiltY += (targetTiltY - currentTiltY) * CONFIG.tiltSmoothness;

            // Применяем трансформацию (если не идёт анимация клика)
            if (!isClicked) {
                const floatY = Math.sin(floatTime) * CONFIG.floatAmplitude;
                logo.style.transform = `
                    rotateX(${currentTiltX}deg) 
                    rotateY(${currentTiltY}deg)
                    translateY(${floatY}px)
                `;
            }

            requestAnimationFrame(updateTilt);
        }

        updateTilt();
    }

    // ============================================
    //  3. АНИМАЦИЯ ПРИ КЛИКЕ
    // ============================================
    function initClickEffect() {
        logo.addEventListener('click', (e) => {
            // Предотвращаем множественные клики во время анимации
            if (isClicked) return;

            isClicked = true;

            // Добавляем класс анимации
            logo.classList.remove('logo-clicked');
            void logo.offsetWidth; // Перезапуск анимации
            logo.classList.add('logo-clicked');

            // Создаём эффект волн (ripple)
            createRipple(e);

            // Сбрасываем флаг после анимации
            setTimeout(() => {
                isClicked = false;
                logo.classList.remove('logo-clicked');
            }, CONFIG.clickDuration);

            console.log('[Logo] Клик!');
        });
    }

    // Эффект волн при клике
    function createRipple(e) {
        const ripple = document.createElement('div');
        const rect = logo.getBoundingClientRect();
        const size = Math.max(rect.width, rect.height) * 1.5;

        ripple.style.cssText = `
            position: fixed;
            width: ${size}px;
            height: ${size}px;
            left: ${e.clientX - size / 2}px;
            top: ${e.clientY - size / 2}px;
            border-radius: 50%;
            background: radial-gradient(circle, rgba(255,0,0,0.4) 0%, transparent 70%);
            pointer-events: none;
            z-index: 9999;
            animation: rippleExpand 0.6s ease-out forwards;
        `;

        // Добавляем анимацию ripple
        const style = document.createElement('style');
        style.textContent = `
            @keyframes rippleExpand {
                0% { transform: scale(0); opacity: 1; }
                100% { transform: scale(1); opacity: 0; }
            }
        `;
        document.head.appendChild(style);

        document.body.appendChild(ripple);

        setTimeout(() => {
            ripple.remove();
            style.remove();
        }, 600);
    }

    // ============================================
    //  ПЛАВАЮЩАЯ АНИМАЦИЯ (IDLE)
    // ============================================
    function startFloatAnimation() {
        function animate() {
            floatTime += 0.02 * CONFIG.floatSpeed;
            requestAnimationFrame(animate);
        }
        animate();
    }

    // ============================================
    //  ПУБЛИЧНЫЙ API (для управления извне)
    // ============================================
    window.LogoAPI = {
        // Перезапустить анимацию появления
        replay: function() {
            if (!logo) return;
            logo.classList.remove('logo-visible');
            logo.classList.add('logo-hidden');
            setTimeout(() => {
                logo.classList.remove('logo-hidden');
                logo.classList.add('logo-visible');
            }, 100);
        },

        // Изменить настройки на лету
        setConfig: function(newConfig) {
            Object.assign(CONFIG, newConfig);
        },

        // Получить текущие настройки
        getConfig: function() {
            return { ...CONFIG };
        },

        // Уничтожить (убрать все эффекты)
        destroy: function() {
            if (logo) {
                logo.classList.remove('logo-animated', 'logo-visible', 'logo-hidden', 'logo-glow');
                logo.style.transform = '';
            }
        }
    };

    console.log('[Logo] Готов! Доступно API: window.LogoAPI');
})();
