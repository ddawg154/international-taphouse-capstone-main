import { Layout } from './components/Layout.jsx';
import { Link, useRouter } from './lib/router.jsx';
import { useTitle } from './lib/site.js';
import { Book } from './pages/Book.jsx';
import { Home } from './pages/Home.jsx';
import { Menu } from './pages/Menu.jsx';
import { Quiz } from './pages/Quiz.jsx';
import { StaffLogin } from './pages/StaffLogin.jsx';
import { StaffPortal } from './pages/StaffPortal.jsx';
import { Trivia } from './pages/Trivia.jsx';

const ROUTES = {
  '/': Home,
  '/menu': Menu,
  '/book': Book,
  '/quiz': Quiz,
  '/trivia': Trivia,
  '/staff': StaffPortal,
  '/staff/login': StaffLogin,
};

function NotFound() {
  useTitle('Not found');
  return (
    <div className="narrow center">
      <h1 className="plank header-plank">
        Keg's <span className="amp">Empty</span>
      </h1>
      <div className="plank big">
        <p>That page isn't on tap.</p>
        <Link className="btn yellow mt" to="/">
          Back to the home page
        </Link>
      </div>
    </div>
  );
}

export function App() {
  const { path } = useRouter();
  const clean = path.length > 1 ? path.replace(/\/+$/, '') : path;
  const Page = ROUTES[clean] ?? NotFound;
  return (
    <Layout>
      <Page key={clean} />
    </Layout>
  );
}
